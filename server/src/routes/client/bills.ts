import { Router, type Response } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { AuditLog } from "../../models/AuditLog.js";
import { Bill } from "../../models/Bill.js";
import { BillVersion } from "../../models/BillVersion.js";
import { Buyer } from "../../models/Buyer.js";
import { BillBuildError, prepareBill, type BillSnapshot } from "../../services/bill-snapshot.js";
import { financialYearFor } from "../../services/bill-number.js";
import { renderBillPdf } from "../../services/bill-pdf.js";
import { billDraftSchema, billInputSchema, objectIdSchema } from "../../domain/bill-schema.js";

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(120).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(["all", "draft", "issued", "void"]).default("all"),
});
const versionQuerySchema = z.object({
  version: z.coerce.number().int().min(1).optional(),
});
const editSchema = z.object({
  summary: z.string().trim().max(500).default("Bill updated"),
  bill: billInputSchema,
}).strict();
const printBodySchema = z.object({
  version: z.number().int().min(1).optional(),
}).strict();

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === 11000;
}

function normalizeBuyerName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

function cleanFilename(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, "-");
}

type BillPreviewInput = z.infer<typeof billInputSchema>;
type ExistingBillPreview = {
  billNumber: string;
  financialYear: string;
  currentSnapshot: unknown;
  buyerId?: { toString(): string } | null;
};

async function prepareBillPreviewSnapshot(
  clientId: string,
  input: BillPreviewInput,
  existingBill?: ExistingBillPreview,
): Promise<BillSnapshot> {
  const billNumber = existingBill?.billNumber ?? (input.billNumber || "PREVIEW");
  const financialYear = existingBill?.financialYear ?? financialYearFor(input.invoiceDate);
  const prepared = await prepareBill(clientId, billNumber, financialYear, input);
  if (!existingBill) return prepared.snapshot;

  const currentSnapshot = existingBill.currentSnapshot as BillSnapshot;
  if (input.companyAddressId === undefined && input.gstRegistrationId === undefined) {
    prepared.snapshot.company = currentSnapshot.company;
    prepared.snapshot.termsAndConditions = currentSnapshot.termsAndConditions;
  }
  if (!input.buyer && input.buyerId === existingBill.buyerId?.toString()) {
    prepared.snapshot.buyer = currentSnapshot.buyer;
  }
  return prepared.snapshot;
}

function sendPdfResponse(
  response: Response,
  pdf: Buffer,
  disposition: "inline" | "attachment",
  filename: string,
): void {
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", `${disposition}; filename="${cleanFilename(filename)}"`);
  response.setHeader("Content-Length", pdf.length);
  response.setHeader("Cache-Control", "private, no-store");
  response.send(pdf);
}

async function persistNewBuyer(
  clientId: string,
  buyerData: NonNullable<Awaited<ReturnType<typeof prepareBill>>["buyerToSave"]>,
): Promise<{ buyer: InstanceType<typeof Buyer>; created: boolean }> {
  const normalizedName = normalizeBuyerName(buyerData.name);
  const existing = await Buyer.findOne({ clientId, normalizedName });
  if (existing) return { buyer: existing, created: false };

  try {
    const buyer = await Buyer.create({
      ...buyerData,
      name: buyerData.name.trim().replace(/\s+/g, " "),
      normalizedName,
      clientId,
    });
    return { buyer, created: true };
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const duplicate = await Buyer.findOne({ clientId, normalizedName });
    if (!duplicate) throw error;
    return { buyer: duplicate, created: false };
  }
}

async function removeCreatedBill(
  billId: string | undefined,
  versionId: string | undefined,
  createdBuyerId: string | undefined,
  clientId: string,
): Promise<void> {
  if (versionId) await BillVersion.deleteOne({ _id: versionId, clientId });
  if (billId) await Bill.deleteOne({ _id: billId, clientId });
  if (createdBuyerId) {
    const referenced = await Bill.exists({ clientId, buyerId: createdBuyerId });
    if (!referenced) await Buyer.deleteOne({ _id: createdBuyerId, clientId });
  }
}

async function getBillVersion(
  clientId: string,
  billId: string,
  versionNumber?: number,
): Promise<{ bill: InstanceType<typeof Bill>; snapshot: BillSnapshot; versionNumber: number } | null> {
  const bill = await Bill.findOne({ _id: billId, clientId });
  if (!bill || bill.status === "draft") return null;

  if (versionNumber === undefined || versionNumber === bill.currentVersion) {
    return {
      bill,
      snapshot: bill.currentSnapshot as BillSnapshot,
      versionNumber: bill.currentVersion,
    };
  }

  const version = await BillVersion.findOne({
    billId: bill._id,
    clientId,
    versionNumber,
  }).lean();
  if (!version) return null;
  return {
    bill,
    snapshot: version.completeBillSnapshot as BillSnapshot,
    versionNumber: version.versionNumber,
  };
}

function sendBuildError(error: unknown, response: import("express").Response): boolean {
  if (error instanceof BillBuildError) {
    response.status(error.statusCode).json({ error: { code: error.code, message: error.message } });
    return true;
  }
  if (error instanceof RangeError) {
    response.status(400).json({ error: { code: "INVALID_BILL", message: error.message } });
    return true;
  }
  return false;
}

export const billsRouter = Router();

billsRouter.get("/", async (request, response) => {
  const parsed = listQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill filters are invalid." } });
    return;
  }
  const { page, limit, q, from, to, status } = parsed.data;
  if (from && to && from > to) {
    response.status(400).json({ error: { code: "INVALID_DATE_RANGE", message: "Start date must be on or before end date." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const filter: Record<string, unknown> = { clientId };
  if (status !== "all") filter.status = status;
  const conditions: Array<Record<string, unknown>> = [];
  if (from || to) {
    const dateFilter: Record<string, string> = {};
    if (from) dateFilter.$gte = from;
    if (to) dateFilter.$lte = to;
    conditions.push({
      $or: [
        { "currentSnapshot.invoice.date": dateFilter },
        { "draftData.invoiceDate": dateFilter },
      ],
    });
  }
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const search = new RegExp(escaped, "i");
    conditions.push({
      $or: [
        { billNumber: search },
        { "currentSnapshot.buyer.name": search },
        { "draftData.newBuyer.name": search },
      ],
    });
  }
  if (conditions.length) filter.$and = conditions;

  const [bills, total] = await Promise.all([
    Bill.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Bill.countDocuments(filter),
  ]);
  const draftBuyerIds = bills
    .filter((bill) => bill.status === "draft" && !bill.draftData?.newBuyerMode && bill.draftData?.buyerId)
    .map((bill) => bill.draftData.buyerId);
  const savedBuyers = draftBuyerIds.length
    ? await Buyer.find({ _id: { $in: draftBuyerIds }, clientId }).select("_id name").lean()
    : [];
  const savedBuyerNames = new Map(savedBuyers.map((buyer) => [buyer._id.toString(), buyer.name]));
  response.json({
    bills: bills.map((bill) => {
      const isDraft = bill.status === "draft";
      const draftData = isDraft ? bill.draftData as z.output<typeof billDraftSchema> : null;
      const snapshot = isDraft ? null : bill.currentSnapshot as BillSnapshot;
      return {
        id: bill._id.toString(),
        billNumber: isDraft ? null : bill.billNumber,
        buyerName: isDraft
          ? draftData!.newBuyerMode
            ? draftData!.newBuyer.name
            : savedBuyerNames.get(draftData!.buyerId) ?? ""
          : String(snapshot!.buyer.name ?? ""),
        billDate: isDraft ? draftData!.invoiceDate : snapshot!.invoice.date,
        taxableValue: isDraft ? "" : snapshot!.totals.taxableValueAfterCharges,
        taxAmount: isDraft ? "" : snapshot!.totals.totalTax,
        grandTotal: isDraft ? "" : snapshot!.totals.grandTotal,
        lastUpdatedAt: bill.updatedAt,
        currentVersion: isDraft ? 0 : bill.currentVersion,
        status: bill.status,
      };
    }),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

billsRouter.post("/preview", async (request, response) => {
  const parsed = billInputSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill details are invalid." } });
    return;
  }

  try {
    const snapshot = await prepareBillPreviewSnapshot(request.user!.clientId!, parsed.data);
    response.json({ snapshot });
  } catch (error) {
    if (sendBuildError(error, response)) return;
    throw error;
  }
});

billsRouter.post("/preview/pdf", async (request, response) => {
  const parsed = billInputSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill details are invalid." } });
    return;
  }

  try {
    const snapshot = await prepareBillPreviewSnapshot(request.user!.clientId!, parsed.data);
    const pdf = await renderBillPdf(snapshot);
    sendPdfResponse(response, pdf, "inline", "bill-preview.pdf");
  } catch (error) {
    if (sendBuildError(error, response)) return;
    throw error;
  }
});

billsRouter.post("/", async (request, response) => {
  const parsed = billInputSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill details are invalid." } });
    return;
  }
  const billNumber = parsed.data.billNumber;
  if (!billNumber) {
    response.status(400).json({
      error: { code: "BILL_NUMBER_REQUIRED", message: "Enter an invoice number before generating the bill." },
    });
    return;
  }

  const clientId = request.user!.clientId!;
  if (await Bill.exists({ clientId, billNumber })) {
    response.status(409).json({
      error: { code: "DUPLICATE_BILL_NUMBER", message: "This invoice number is already in use." },
    });
    return;
  }
  const financialYear = financialYearFor(parsed.data.invoiceDate);
  let prepared;
  try {
    prepared = await prepareBill(clientId, billNumber, financialYear, parsed.data);
  } catch (error) {
    if (sendBuildError(error, response)) return;
    throw error;
  }

  prepared.snapshot.invoice.billNumber = billNumber;
  prepared.snapshot.invoice.financialYear = financialYear;

  let bill: InstanceType<typeof Bill> | undefined;
  let version: InstanceType<typeof BillVersion> | undefined;
  let createdBuyerId: string | undefined;
  try {
    bill = await Bill.create({
      clientId,
      buyerId: prepared.buyerId,
      billNumber,
      financialYear,
      currentVersion: 1,
      currentSnapshot: prepared.snapshot,
      createdBy: request.user!.id,
    });
    version = await BillVersion.create({
      billId: bill._id,
      clientId,
      versionNumber: 1,
      completeBillSnapshot: prepared.snapshot,
      changedBy: request.user!.id,
      changeSummary: "Original bill",
    });

    if (prepared.buyerToSave) {
      const result = await persistNewBuyer(clientId, prepared.buyerToSave);
      if (result.created) createdBuyerId = result.buyer.id;
      bill.buyerId = result.buyer._id;
      await bill.save();
    }

    await AuditLog.create({
      actorUserId: request.user!.id,
      actorRole: "client",
      clientId,
      action: "client.bill.generated",
      entityType: "Bill",
      entityId: bill._id,
      details: { billNumber: bill.billNumber, versionNumber: 1 },
    });
  } catch (error) {
    try {
      await removeCreatedBill(bill?.id, version?.id, createdBuyerId, clientId);
    } catch (cleanupError) {
      console.error("Unable to roll back partially generated bill", cleanupError);
    }
    if (isDuplicateKeyError(error)) {
      response.status(409).json({
        error: { code: "DUPLICATE_BILL_NUMBER", message: "This invoice number is already in use." },
      });
      return;
    }
    throw error;
  }

  response.status(201).json({
    bill: {
      id: bill!.id,
      billNumber: bill!.billNumber,
      currentVersion: bill!.currentVersion,
      snapshot: prepared.snapshot,
    },
  });
});

billsRouter.post("/drafts", async (request, response) => {
  const parsed = billDraftSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill draft details are invalid." } });
    return;
  }

  const id = new Types.ObjectId();
  const draftData = parsed.data;
  const draft = await Bill.create({
    _id: id,
    clientId: request.user!.clientId,
    buyerId: !draftData.newBuyerMode && draftData.buyerId ? draftData.buyerId : null,
    billNumber: `DRAFT-${id.toString()}`,
    financialYear: "DRAFT",
    currentVersion: 1,
    currentSnapshot: { draft: true },
    status: "draft",
    draftData,
    createdBy: request.user!.id,
  });
  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId: request.user!.clientId,
    action: "client.bill.draft_saved",
    entityType: "Bill",
    entityId: draft._id,
  });

  response.status(201).json({
    bill: { id: draft.id, billNumber: null, status: draft.status, draftData },
  });
});

billsRouter.patch("/:billId/draft", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  const parsedBody = billDraftSchema.safeParse(request.body);
  if (!parsedId.success || !parsedBody.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill draft details are invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const draft = await Bill.findOne({ _id: parsedId.data, clientId, status: "draft" });
  if (!draft) {
    const existing = await Bill.exists({ _id: parsedId.data, clientId });
    response.status(existing ? 409 : 404).json({
      error: {
        code: existing ? "BILL_NOT_DRAFT" : "BILL_NOT_FOUND",
        message: existing ? "Only a draft bill can be saved as a draft." : "Bill was not found.",
      },
    });
    return;
  }

  draft.draftData = parsedBody.data;
  draft.buyerId = !parsedBody.data.newBuyerMode && parsedBody.data.buyerId
    ? new Types.ObjectId(parsedBody.data.buyerId)
    : null;
  await draft.save();
  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId,
    action: "client.bill.draft_saved",
    entityType: "Bill",
    entityId: draft._id,
  });

  response.json({
    bill: { id: draft.id, billNumber: null, status: draft.status, draftData: parsedBody.data },
  });
});

billsRouter.post("/:billId/generate", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  const parsedBody = billInputSchema.safeParse(request.body);
  if (!parsedId.success || !parsedBody.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill details are invalid." } });
    return;
  }
  const billNumber = parsedBody.data.billNumber;
  if (!billNumber) {
    response.status(400).json({
      error: { code: "BILL_NUMBER_REQUIRED", message: "Enter an invoice number before generating the bill." },
    });
    return;
  }

  const clientId = request.user!.clientId!;
  const draft = await Bill.findOne({ _id: parsedId.data, clientId, status: "draft" });
  if (!draft) {
    const existing = await Bill.exists({ _id: parsedId.data, clientId });
    response.status(existing ? 409 : 404).json({
      error: {
        code: existing ? "BILL_NOT_DRAFT" : "BILL_NOT_FOUND",
        message: existing ? "Only a draft bill can be generated." : "Bill was not found.",
      },
    });
    return;
  }

  if (await Bill.exists({ clientId, billNumber })) {
    response.status(409).json({
      error: { code: "DUPLICATE_BILL_NUMBER", message: "This invoice number is already in use." },
    });
    return;
  }

  const invoiceDate = parsedBody.data.invoiceDate;
  const financialYear = financialYearFor(invoiceDate);
  let prepared;
  try {
    prepared = await prepareBill(clientId, billNumber, financialYear, parsedBody.data);
  } catch (error) {
    if (sendBuildError(error, response)) return;
    throw error;
  }

  prepared.snapshot.invoice.billNumber = billNumber;
  prepared.snapshot.invoice.financialYear = financialYear;

  let createdBuyerId: string | undefined;
  if (prepared.buyerToSave) {
    const buyerResult = await persistNewBuyer(clientId, prepared.buyerToSave);
    prepared.buyerId = buyerResult.buyer.id;
    if (buyerResult.created) createdBuyerId = buyerResult.buyer.id;
  }

  let version: InstanceType<typeof BillVersion>;
  try {
    version = await BillVersion.create({
      billId: draft._id,
      clientId,
      versionNumber: 1,
      completeBillSnapshot: prepared.snapshot,
      changedBy: request.user!.id,
      changeSummary: "Original bill",
    });
  } catch (error) {
    await removeCreatedBill(undefined, undefined, createdBuyerId, clientId);
    throw error;
  }

  let generated: InstanceType<typeof Bill> | null;
  try {
    generated = await Bill.findOneAndUpdate(
      { _id: draft._id, clientId, status: "draft" },
      {
        $set: {
          buyerId: prepared.buyerId,
          billNumber,
          financialYear,
          currentVersion: 1,
          currentSnapshot: prepared.snapshot,
          status: "issued",
          draftData: null,
        },
        $unset: { sequenceNumber: 1 },
      },
      { new: true, runValidators: true },
    );
  } catch (error) {
    await version.deleteOne();
    await removeCreatedBill(undefined, undefined, createdBuyerId, clientId);
    if (isDuplicateKeyError(error)) {
      response.status(409).json({
        error: { code: "DUPLICATE_BILL_NUMBER", message: "This invoice number is already in use." },
      });
      return;
    }
    throw error;
  }
  if (!generated) {
    await version.deleteOne();
    await removeCreatedBill(undefined, undefined, createdBuyerId, clientId);
    response.status(409).json({ error: { code: "BILL_NOT_DRAFT", message: "This draft was already generated." } });
    return;
  }

  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId,
    action: "client.bill.generated",
    entityType: "Bill",
    entityId: generated._id,
    details: { billNumber: generated.billNumber, versionNumber: 1 },
  });

  response.status(200).json({
    bill: {
      id: generated.id,
      billNumber: generated.billNumber,
      currentVersion: generated.currentVersion,
      snapshot: prepared.snapshot,
    },
  });
});

billsRouter.post("/:billId/preview", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  const parsed = billInputSchema.safeParse(request.body);
  if (!parsedId.success || !parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill ID or details are invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const bill = await Bill.findOne({ _id: parsedId.data, clientId });
  if (!bill) {
    response.status(404).json({ error: { code: "BILL_NOT_FOUND", message: "Bill was not found." } });
    return;
  }
  if (bill.status === "draft") {
    response.status(409).json({ error: { code: "BILL_NOT_GENERATED", message: "Generate this draft before previewing it as an issued bill." } });
    return;
  }
  try {
    const snapshot = await prepareBillPreviewSnapshot(clientId, parsed.data, bill);
    response.json({ snapshot });
  } catch (error) {
    if (sendBuildError(error, response)) return;
    throw error;
  }
});

billsRouter.post("/:billId/preview/pdf", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  const parsed = billInputSchema.safeParse(request.body);
  if (!parsedId.success || !parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill ID or details are invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const bill = await Bill.findOne({ _id: parsedId.data, clientId });
  if (!bill) {
    response.status(404).json({ error: { code: "BILL_NOT_FOUND", message: "Bill was not found." } });
    return;
  }
  if (bill.status === "draft") {
    response.status(409).json({ error: { code: "BILL_NOT_GENERATED", message: "Generate this draft before previewing it as an issued bill." } });
    return;
  }
  try {
    const snapshot = await prepareBillPreviewSnapshot(clientId, parsed.data, bill);
    const pdf = await renderBillPdf(snapshot);
    sendPdfResponse(response, pdf, "inline", `${bill.billNumber}-preview.pdf`);
  } catch (error) {
    if (sendBuildError(error, response)) return;
    throw error;
  }
});

billsRouter.get("/:billId/versions", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  if (!parsedId.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill ID is invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const bill = await Bill.findOne({ _id: parsedId.data, clientId }).select("_id");
  if (!bill) {
    response.status(404).json({ error: { code: "BILL_NOT_FOUND", message: "Bill was not found." } });
    return;
  }
  const versions = await BillVersion.find({ billId: bill._id, clientId })
    .sort({ versionNumber: -1 })
    .select("versionNumber changedBy changeSummary createdAt")
    .lean();
  response.json({ versions });
});

billsRouter.get("/:billId/pdf/download", async (request, response) => {
  await sendBillPdf(request, response, "attachment");
});

billsRouter.get("/:billId/pdf", async (request, response) => {
  await sendBillPdf(request, response, "inline");
});

async function sendBillPdf(
  request: import("express").Request,
  response: import("express").Response,
  disposition: "inline" | "attachment",
): Promise<void> {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  const parsedVersion = versionQuerySchema.safeParse(request.query);
  if (!parsedId.success || !parsedVersion.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill ID or version is invalid." } });
    return;
  }
  const clientId = request.user!.clientId!;
  const result = await getBillVersion(clientId, parsedId.data, parsedVersion.data.version);
  if (!result) {
    response.status(404).json({ error: { code: "BILL_VERSION_NOT_FOUND", message: "Bill or version was not found." } });
    return;
  }

  const pdf = await renderBillPdf(result.snapshot);
  if (disposition === "attachment") {
    await AuditLog.create({
      actorUserId: request.user!.id,
      actorRole: "client",
      clientId,
      action: "client.bill.pdf_downloaded",
      entityType: "Bill",
      entityId: result.bill._id,
      details: { versionNumber: result.versionNumber },
    });
  }
  const filename = `${cleanFilename(result.bill.billNumber)}-v${result.versionNumber}.pdf`;
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader("Content-Disposition", `${disposition}; filename="${filename}"`);
  response.setHeader("Content-Length", pdf.length);
  response.send(pdf);
}

billsRouter.get("/:billId", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  const parsedVersion = versionQuerySchema.safeParse(request.query);
  if (!parsedId.success || !parsedVersion.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill ID or version is invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const bill = await Bill.findOne({ _id: parsedId.data, clientId });
  if (bill?.status === "draft" && parsedVersion.data.version === undefined) {
    response.json({
      bill: {
        id: bill.id,
        billNumber: null,
        buyerId: bill.buyerId?.toString() ?? null,
        status: bill.status,
        currentVersion: 0,
        selectedVersion: 0,
        draftData: bill.draftData,
      },
    });
    return;
  }
  const result = await getBillVersion(clientId, parsedId.data, parsedVersion.data.version);
  if (!result) {
    response.status(404).json({ error: { code: "BILL_VERSION_NOT_FOUND", message: "Bill or version was not found." } });
    return;
  }
  response.json({
    bill: {
      id: result.bill.id,
      billNumber: result.bill.billNumber,
      buyerId: result.bill.buyerId?.toString() ?? null,
      status: result.bill.status,
      currentVersion: result.bill.currentVersion,
      selectedVersion: result.versionNumber,
      snapshot: result.snapshot,
    },
  });
});

billsRouter.patch("/:billId", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  const parsedBody = editSchema.safeParse(request.body);
  if (!parsedId.success || !parsedBody.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill update details are invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const bill = await Bill.findOne({ _id: parsedId.data, clientId });
  if (!bill) {
    response.status(404).json({ error: { code: "BILL_NOT_FOUND", message: "Bill was not found." } });
    return;
  }
  if (bill.status === "draft") {
    response.status(409).json({ error: { code: "BILL_NOT_GENERATED", message: "Use the draft workflow to update this bill." } });
    return;
  }
  const oldSnapshot = bill.currentSnapshot as BillSnapshot;
  let prepared;
  try {
    prepared = await prepareBill(clientId, bill.billNumber, bill.financialYear, parsedBody.data.bill);
  } catch (error) {
    if (sendBuildError(error, response)) return;
    throw error;
  }
  prepared.snapshot.invoice.billNumber = bill.billNumber;
  prepared.snapshot.invoice.financialYear = bill.financialYear;
  if (parsedBody.data.bill.companyAddressId === undefined && parsedBody.data.bill.gstRegistrationId === undefined) {
    prepared.snapshot.company = oldSnapshot.company;
    prepared.snapshot.termsAndConditions = oldSnapshot.termsAndConditions;
  }
  if (!parsedBody.data.bill.buyer && parsedBody.data.bill.buyerId === bill.buyerId?.toString()) {
    prepared.snapshot.buyer = oldSnapshot.buyer;
  }

  let newBuyerId: string | undefined;
  if (prepared.buyerToSave) {
    const result = await persistNewBuyer(clientId, prepared.buyerToSave);
    prepared.buyerId = result.buyer.id;
    if (result.created) newBuyerId = result.buyer.id;
  }

  const nextVersion = bill.currentVersion + 1;
  let version: InstanceType<typeof BillVersion> | undefined;
  try {
    version = await BillVersion.create({
      billId: bill._id,
      clientId,
      versionNumber: nextVersion,
      completeBillSnapshot: prepared.snapshot,
      changedBy: request.user!.id,
      changeSummary: parsedBody.data.summary,
    });
  } catch (error) {
    if (newBuyerId) await Buyer.deleteOne({ _id: newBuyerId, clientId });
    if (isDuplicateKeyError(error)) {
      response.status(409).json({ error: { code: "VERSION_CONFLICT", message: "The bill was updated by another request. Reload it and try again." } });
      return;
    }
    throw error;
  }

  const updated = await Bill.findOneAndUpdate(
    { _id: bill._id, clientId, currentVersion: bill.currentVersion },
    {
      $set: { currentVersion: nextVersion, currentSnapshot: prepared.snapshot, buyerId: prepared.buyerId },
    },
    { new: true, runValidators: true },
  );
  if (!updated) {
    await version.deleteOne();
    if (newBuyerId) await Buyer.deleteOne({ _id: newBuyerId, clientId });
    response.status(409).json({ error: { code: "VERSION_CONFLICT", message: "The bill was updated by another request. Reload it and try again." } });
    return;
  }

  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId,
    action: "client.bill.edited",
    entityType: "Bill",
    entityId: bill._id,
    details: { billNumber: bill.billNumber, versionNumber: nextVersion, changeSummary: parsedBody.data.summary },
  });
  response.json({
    bill: {
      id: updated.id,
      billNumber: updated.billNumber,
      currentVersion: updated.currentVersion,
      snapshot: prepared.snapshot,
    },
  });
});

billsRouter.delete("/:billId", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  if (!parsedId.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Bill ID is invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const bill = await Bill.findOne({ _id: parsedId.data, clientId });
  if (!bill) {
    response.status(404).json({ error: { code: "BILL_NOT_FOUND", message: "Bill was not found." } });
    return;
  }

  await BillVersion.deleteMany({ billId: bill._id, clientId });
  await bill.deleteOne();

  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId,
    action: "client.bill.deleted",
    entityType: "Bill",
    entityId: bill._id,
    details: { billNumber: bill.status === "draft" ? null : bill.billNumber, status: bill.status },
  });
  response.status(204).end();
});

billsRouter.post("/:billId/print", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.billId);
  const parsedBody = printBodySchema.safeParse(request.body ?? {});
  if (!parsedId.success || !parsedBody.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Print request is invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const result = await getBillVersion(clientId, parsedId.data, parsedBody.data.version);
  if (!result) {
    response.status(404).json({ error: { code: "BILL_VERSION_NOT_FOUND", message: "Bill or version was not found." } });
    return;
  }
  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId,
    action: "client.bill.print_initiated",
    entityType: "Bill",
    entityId: result.bill._id,
    details: { versionNumber: result.versionNumber },
  });
  response.status(204).end();
});
