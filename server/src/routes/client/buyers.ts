import { Router } from "express";
import { z } from "zod";
import { buyerInputSchema, buyerPatchInputSchema } from "../../domain/buyer-schema.js";
import { AuditLog } from "../../models/AuditLog.js";
import { Bill } from "../../models/Bill.js";
import { Buyer } from "../../models/Buyer.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);
const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(120).optional(),
});

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === 11000;
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const buyersRouter = Router();

buyersRouter.get("/", async (request, response) => {
  const parsedQuery = listQuerySchema.safeParse(request.query);
  if (!parsedQuery.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Buyer filters are invalid." } });
    return;
  }

  const { page, limit, q } = parsedQuery.data;
  const filter: Record<string, unknown> = { clientId: request.user!.clientId };
  if (q) filter.name = new RegExp(escapeRegex(q), "i");
  const [buyers, total] = await Promise.all([
    Buyer.find(filter).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Buyer.countDocuments(filter),
  ]);
  response.json({ buyers, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

buyersRouter.post("/", async (request, response) => {
  const parsed = buyerInputSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Buyer details are invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const name = parsed.data.name.trim().replace(/\s+/g, " ");
  const normalizedName = normalizeName(name);
  const existing = await Buyer.findOne({ clientId, normalizedName });
  if (existing) {
    response.status(200).json({ buyer: existing, duplicate: true });
    return;
  }

  let buyer;
  try {
    buyer = await Buyer.create({ ...parsed.data, name, normalizedName, clientId });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const duplicate = await Buyer.findOne({ clientId, normalizedName });
    if (!duplicate) throw error;
    response.status(200).json({ buyer: duplicate, duplicate: true });
    return;
  }

  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId,
    action: "client.buyer.created",
    entityType: "Buyer",
    entityId: buyer._id,
    details: { name: buyer.name },
  });
  response.status(201).json({ buyer, duplicate: false });
});

buyersRouter.get("/:buyerId", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.buyerId);
  if (!parsedId.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Buyer ID is invalid." } });
    return;
  }

  const buyer = await Buyer.findOne({ _id: parsedId.data, clientId: request.user!.clientId });
  if (!buyer) {
    response.status(404).json({ error: { code: "BUYER_NOT_FOUND", message: "Buyer was not found." } });
    return;
  }

  response.json({ buyer });
});

buyersRouter.patch("/:buyerId", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.buyerId);
  const parsedBody = buyerPatchInputSchema.safeParse(request.body);
  if (!parsedId.success || !parsedBody.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Buyer details are invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const buyer = await Buyer.findOne({ _id: parsedId.data, clientId });
  if (!buyer) {
    response.status(404).json({ error: { code: "BUYER_NOT_FOUND", message: "Buyer was not found." } });
    return;
  }

  Object.assign(buyer, parsedBody.data);
  if (parsedBody.data.name !== undefined) {
    buyer.name = parsedBody.data.name.trim().replace(/\s+/g, " ");
    buyer.normalizedName = normalizeName(buyer.name);
  }
  try {
    await buyer.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      response.status(409).json({ error: { code: "BUYER_EXISTS", message: "A buyer with that name already exists." } });
      return;
    }
    throw error;
  }

  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId,
    action: "client.buyer.updated",
    entityType: "Buyer",
    entityId: buyer._id,
    details: { fields: Object.keys(parsedBody.data) },
  });
  response.json({ buyer });
});

buyersRouter.delete("/:buyerId", async (request, response) => {
  const parsedId = objectIdSchema.safeParse(request.params.buyerId);
  if (!parsedId.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Buyer ID is invalid." } });
    return;
  }

  const clientId = request.user!.clientId!;
  const buyer = await Buyer.findOne({ _id: parsedId.data, clientId });
  if (!buyer) {
    response.status(404).json({ error: { code: "BUYER_NOT_FOUND", message: "Buyer was not found." } });
    return;
  }
  if (await Bill.exists({ clientId, buyerId: buyer._id })) {
    response.status(409).json({ error: { code: "BUYER_IN_USE", message: "This buyer is linked to bill history and cannot be deleted." } });
    return;
  }

  await buyer.deleteOne();
  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId,
    action: "client.buyer.deleted",
    entityType: "Buyer",
    entityId: buyer._id,
    details: { name: buyer.name },
  });
  response.status(204).end();
});
