import { randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuditLog } from "./models/AuditLog.js";
import { Bill } from "./models/Bill.js";
import { BillCounter } from "./models/BillCounter.js";
import { BillVersion } from "./models/BillVersion.js";
import { Buyer } from "./models/Buyer.js";
import { Client } from "./models/Client.js";
import { RefreshSession } from "./models/RefreshSession.js";
import { User } from "./models/User.js";
import { hashPassword } from "./security/password.js";

const mongoTestUri = process.env.MONGODB_TEST_URI;
const databaseName = `client-billing-test-${randomUUID()}`;
const origin = "http://localhost:5173";
let server: Server | undefined;
let baseUrl: string;
let clientId: string;
let buyerId: string;

function sessionCookie(response: Response): string {
  const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
  return cookies.join("; ");
}

async function postJson(path: string, body: unknown, cookie?: string): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe.skipIf(!mongoTestUri)("authentication and Admin API integration", () => {
  beforeAll(async () => {
    const isolatedUri = new URL(mongoTestUri!);
    isolatedUri.pathname = `/${databaseName}`;
    process.env.NODE_ENV = "test";
    process.env.MONGODB_URI = isolatedUri.toString();
    process.env.APP_ORIGIN = origin;
    process.env.ACCESS_TOKEN_SECRET = randomBytes(48).toString("hex");
    process.env.REFRESH_TOKEN_SECRET = randomBytes(48).toString("hex");

    await mongoose.connect(isolatedUri.toString());
    const [{ app }] = await Promise.all([
      import("./app.js"),
      User.init(),
      Client.init(),
      Bill.init(),
      BillCounter.init(),
      BillVersion.init(),
      Buyer.init(),
      RefreshSession.init(),
      AuditLog.init(),
    ]);

    await User.create({
      name: "Integration Admin",
      email: "admin@example.test",
      passwordHash: await hashPassword("admin-test-password-123"),
      role: "admin",
      isActive: true,
      onboardingCompleted: true,
    });

    server = app.listen(0);
    await new Promise<void>((resolve, reject) => {
      server!.once("listening", resolve);
      server!.once("error", reject);
    });
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Unable to start API integration test server.");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  }, 30_000);

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((error) => error ? reject(error) : resolve());
      });
    }

    try {
      if (mongoose.connection.readyState === 1) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    }
  }, 30_000);

  it("manages Client accounts and enforces authentication, roles, rotation, and freeze controls", async () => {
    const invalidLogin = await postJson("/api/auth/login", {
      login: "admin@example.test",
      password: "wrong-password",
    });
    expect(invalidLogin.status).toBe(401);

    const adminLogin = await postJson("/api/auth/login", {
      login: "admin@example.test",
      password: "admin-test-password-123",
    });
    expect(adminLogin.status).toBe(200);
    const adminCookie = sessionCookie(adminLogin);
    expect(adminCookie).toContain("access_token=");
    expect(adminCookie).toContain("refresh_token=");

    const adminMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: adminCookie },
    });
    expect(adminMe.status).toBe(200);
    await expect(adminMe.json()).resolves.toMatchObject({
      user: { role: "admin", email: "admin@example.test", mustChangePassword: false },
    });

    const overview = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: adminCookie },
    });
    expect(overview.status).toBe(200);
    await expect(overview.json()).resolves.toMatchObject({
      totalClients: 0,
      activeClients: 0,
      frozenClients: 0,
    });

    const createResponse = await postJson("/api/admin/clients", {
      companyName: "Example Company",
      name: "Integration Client",
      email: "client@example.test",
      username: "integration-client",
      phone: "555-0101",
    }, adminCookie);
    expect(createResponse.status).toBe(201);
    const created = await createResponse.json() as {
      client: { id: string };
      temporaryPassword: string;
    };
    clientId = created.client.id;
    expect(created.temporaryPassword).toHaveLength(24);

    const duplicateResponse = await postJson("/api/admin/clients", {
      companyName: "Duplicate Company",
      name: "Duplicate User",
      email: "client@example.test",
    }, adminCookie);
    expect(duplicateResponse.status).toBe(409);
    expect(await Client.countDocuments()).toBe(1);

    const details = await fetch(`${baseUrl}/api/admin/clients/${clientId}`, {
      headers: { Cookie: adminCookie },
    });
    expect(details.status).toBe(200);

    const updateResponse = await fetch(`${baseUrl}/api/admin/clients/${clientId}`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        companyName: "Updated Company",
        name: "Updated Client",
        email: "updated-client@example.test",
        phone: "555-0102",
      }),
    });
    expect(updateResponse.status).toBe(200);

    const searchedClients = await fetch(
      `${baseUrl}/api/admin/clients?q=Updated%20Company&status=active&page=1&limit=10`,
      { headers: { Cookie: adminCookie } },
    );
    expect(searchedClients.status).toBe(200);
    await expect(searchedClients.json()).resolves.toMatchObject({
      clients: [{ tradeName: "Updated Company", account: { email: "updated-client@example.test" } }],
      pagination: { total: 1, page: 1 },
    });

    const clientLogin = await postJson("/api/auth/login", {
      login: "updated-client@example.test",
      password: created.temporaryPassword,
    });
    expect(clientLogin.status).toBe(200);
    await expect(clientLogin.clone().json()).resolves.toMatchObject({
      user: { mustChangePassword: true },
    });
    const initialClientCookie = sessionCookie(clientLogin);
    const initialClientProfile = await fetch(`${baseUrl}/api/client/profile`, {
      headers: { Cookie: initialClientCookie },
    });
    expect(initialClientProfile.status).toBe(403);
    await expect(initialClientProfile.json()).resolves.toMatchObject({
      error: { code: "PASSWORD_CHANGE_REQUIRED" },
    });
    const initialClientAudit = await fetch(`${baseUrl}/api/audit`, {
      headers: { Cookie: initialClientCookie },
    });
    expect(initialClientAudit.status).toBe(403);

    const resetResponse = await postJson(`/api/admin/clients/${clientId}/reset-password`, {}, adminCookie);
    expect(resetResponse.status).toBe(200);
    const resetBody = await resetResponse.json() as { temporaryPassword: string };
    expect(resetBody.temporaryPassword).toHaveLength(24);

    const invalidatedClientSession = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: initialClientCookie },
    });
    expect(invalidatedClientSession.status).toBe(401);

    const invalidatedClientLogin = await postJson("/api/auth/login", {
      login: "updated-client@example.test",
      password: created.temporaryPassword,
    });
    expect(invalidatedClientLogin.status).toBe(401);

    const resetClientLogin = await postJson("/api/auth/login", {
      login: "updated-client@example.test",
      password: resetBody.temporaryPassword,
    });
    expect(resetClientLogin.status).toBe(200);
    await expect(resetClientLogin.clone().json()).resolves.toMatchObject({
      user: { mustChangePassword: true },
    });
    const resetClientCookie = sessionCookie(resetClientLogin);
    const concurrentClientLogin = await postJson("/api/auth/login", {
      login: "updated-client@example.test",
      password: resetBody.temporaryPassword,
    });
    expect(concurrentClientLogin.status).toBe(200);
    const concurrentClientCookie = sessionCookie(concurrentClientLogin);

    const wrongCurrentPassword = await postJson("/api/auth/change-password", {
      currentPassword: "wrong-temporary-password",
      newPassword: "permanent-client-password-123",
    }, resetClientCookie);
    expect(wrongCurrentPassword.status).toBe(401);
    const shortNewPassword = await postJson("/api/auth/change-password", {
      currentPassword: resetBody.temporaryPassword,
      newPassword: "short",
    }, resetClientCookie);
    expect(shortNewPassword.status).toBe(400);

    const passwordChange = await postJson("/api/auth/change-password", {
      currentPassword: resetBody.temporaryPassword,
      newPassword: "permanent-client-password-123",
    }, resetClientCookie);
    expect(passwordChange.status).toBe(200);
    await expect(passwordChange.json()).resolves.toMatchObject({
      user: { mustChangePassword: false },
    });

    const currentSession = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: resetClientCookie },
    });
    expect(currentSession.status).toBe(200);
    await expect(currentSession.json()).resolves.toMatchObject({
      user: { mustChangePassword: false },
    });
    const revokedConcurrentSession = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: concurrentClientCookie },
    });
    expect(revokedConcurrentSession.status).toBe(401);

    const rejectedTemporaryLogin = await postJson("/api/auth/login", {
      login: "updated-client@example.test",
      password: resetBody.temporaryPassword,
    });
    expect(rejectedTemporaryLogin.status).toBe(401);
    const permanentLogin = await postJson("/api/auth/login", {
      login: "updated-client@example.test",
      password: "permanent-client-password-123",
    });
    expect(permanentLogin.status).toBe(200);
    await expect(permanentLogin.json()).resolves.toMatchObject({
      user: { mustChangePassword: false },
    });
    const clientCookie = sessionCookie(permanentLogin);

    const profileUpdate = await fetch(`${baseUrl}/api/client/profile`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: clientCookie,
      },
      body: JSON.stringify({
        legalName: "Example Legal Company",
        companyEmail: "office@example.test",
        gstRegistrations: [{
          gstin: "07ABCDE1234F1Z5",
          state: "Delhi",
          stateCode: "07",
          addressId: null,
          registrationType: "",
          isActive: true,
          isDefault: true,
        }],
        contacts: [{
          name: "Integration Client",
          email: "office@example.test",
          phone: "555-0102",
          contactType: "primary",
          isDefault: true,
        }],
        addresses: [{
          label: "Registered office",
          type: "registered",
          line1: "1 Example Road",
          city: "New Delhi",
          state: "Delhi",
          stateCode: "07",
          pin: "110001",
          country: "India",
          isDefault: true,
        }],
      }),
    });
    expect(profileUpdate.status).toBe(200);
    await expect(profileUpdate.json()).resolves.toMatchObject({
      profile: {
        legalName: "Example Legal Company",
        addresses: [{ city: "New Delhi", isDefault: true }],
        gstRegistrations: [{ gstin: "07ABCDE1234F1Z5", state: "Delhi", isDefault: true }],
      },
    });

    const onboarding = await postJson("/api/client/profile/onboarding/complete", {}, clientCookie);
    expect(onboarding.status).toBe(200);

    const clientProfile = await fetch(`${baseUrl}/api/client/profile`, {
      headers: { Cookie: clientCookie },
    });
    await expect(clientProfile.json()).resolves.toMatchObject({
      profile: { legalName: "Example Legal Company" },
    });

    const buyerResponse = await postJson("/api/client/buyers", {
      name: "  Acme   Supplies ",
      contactPerson: "Buyer Contact",
      email: "buyer@example.test",
      phone: "555-0103",
      billingAddress: { city: "Delhi", state: "Delhi", line1: "Buyer Road" },
    }, clientCookie);
    expect(buyerResponse.status).toBe(201);
    const buyerCreated = await buyerResponse.json() as { buyer: { _id: string; name: string } };
    buyerId = buyerCreated.buyer._id;
    expect(buyerCreated.buyer.name).toBe("Acme Supplies");

    const duplicateBuyer = await postJson("/api/client/buyers", {
      name: "acme supplies",
    }, clientCookie);
    expect(duplicateBuyer.status).toBe(200);
    await expect(duplicateBuyer.json()).resolves.toMatchObject({ duplicate: true });

    const buyerList = await fetch(`${baseUrl}/api/client/buyers?q=Acme`, {
      headers: { Cookie: clientCookie },
    });
    await expect(buyerList.json()).resolves.toMatchObject({
      buyers: [{ _id: buyerId, name: "Acme Supplies" }],
    });

    const adminClientAccess = await fetch(`${baseUrl}/api/client/profile`, {
      headers: { Cookie: adminCookie },
    });
    expect(adminClientAccess.status).toBe(403);

    const secondClientResponse = await postJson("/api/admin/clients", {
      companyName: "Second Company",
      name: "Second Contact",
      email: "second@example.test",
    }, adminCookie);
    expect(secondClientResponse.status).toBe(201);
    const secondClient = await secondClientResponse.json() as {
      client: { id: string };
      temporaryPassword: string;
    };
    const secondLogin = await postJson("/api/auth/login", {
      login: "second@example.test",
      password: secondClient.temporaryPassword,
    });
    await expect(secondLogin.clone().json()).resolves.toMatchObject({
      user: { mustChangePassword: true },
    });
    const secondClientCookie = sessionCookie(secondLogin);
    const crossClientBuyer = await fetch(`${baseUrl}/api/client/buyers/${buyerId}`, {
      headers: { Cookie: secondClientCookie },
    });
    expect(crossClientBuyer.status).toBe(403);
    const secondPasswordChange = await postJson("/api/auth/change-password", {
      currentPassword: secondClient.temporaryPassword,
      newPassword: "second-permanent-password-123",
    }, secondClientCookie);
    expect(secondPasswordChange.status).toBe(200);
    const crossClientBuyerAfterChange = await fetch(`${baseUrl}/api/client/buyers/${buyerId}`, {
      headers: { Cookie: secondClientCookie },
    });
    expect(crossClientBuyerAfterChange.status).toBe(404);

    const billInput = {
      billNumber: "INV/2026-27/0001",
      buyerId,
      invoiceDate: "2026-06-05",
      reverseCharge: false,
      lineItems: [{
        description: "Clear resin",
        hsnSac: "3901",
        quantity: "2.5",
        uom: "KGS",
        rate: "10.20",
      }],
      discount: "0",
      otherCharges: "0",
      taxMode: "intraState",
      cgstRate: "9",
      sgstRate: "9",
      igstRate: "0",
    };
    const billsBeforePreview = await Bill.countDocuments({ clientId });
    const versionsBeforePreview = await BillVersion.countDocuments({ clientId });
    const missingInvoiceNumber = await postJson("/api/client/bills", {
      ...billInput,
      billNumber: "",
    }, clientCookie);
    expect(missingInvoiceNumber.status).toBe(400);

    const invalidInlineBuyerPreview = await postJson("/api/client/bills/preview", {
      ...billInput,
      buyerId: undefined,
      buyer: { name: "Addressless Buyer" },
    }, clientCookie);
    expect(invalidInlineBuyerPreview.status).toBe(400);

    const inlineBuyerPreview = await postJson("/api/client/bills/preview", {
      ...billInput,
      buyerId: undefined,
      buyer: {
        name: "New Company Buyer",
        billingAddress: { line1: "2 Buyer Road", city: "Delhi", state: "Delhi" },
      },
    }, clientCookie);
    expect(inlineBuyerPreview.status).toBe(200);
    await expect(inlineBuyerPreview.json()).resolves.toMatchObject({
      snapshot: {
        buyer: {
          name: "New Company Buyer",
          billingAddress: { line1: "2 Buyer Road", city: "Delhi", state: "Delhi" },
        },
      },
    });

    const previewResponse = await postJson("/api/client/bills/preview", billInput, clientCookie);
    expect(previewResponse.status).toBe(200);
    const preview = await previewResponse.json() as {
      snapshot: {
        invoice: { billNumber: string };
        buyer: { billingAddress: { line1: string; city: string }; shippingAddress: Record<string, unknown> };
        totals: { grandTotal: string };
      };
    };
    expect(preview).toMatchObject({
      snapshot: {
        invoice: { billNumber: "INV/2026-27/0001" },
        buyer: { billingAddress: { line1: "Buyer Road", city: "Delhi" } },
        totals: { grandTotal: "30.00" },
      },
    });
    expect(preview.snapshot.buyer.billingAddress).not.toHaveProperty("$__parent");
    expect(preview.snapshot.buyer.shippingAddress).not.toHaveProperty("$__parent");
    const previewPdfResponse = await postJson("/api/client/bills/preview/pdf", billInput, clientCookie);
    expect(previewPdfResponse.status).toBe(200);
    expect(previewPdfResponse.headers.get("content-type")).toContain("application/pdf");
    expect(previewPdfResponse.headers.get("content-disposition")).toContain("inline");
    expect(Buffer.from(await previewPdfResponse.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    expect(await Bill.countDocuments({ clientId })).toBe(billsBeforePreview);
    expect(await BillVersion.countDocuments({ clientId })).toBe(versionsBeforePreview);

    const emptyDraft = {
      billNumber: "",
      buyerId: "",
      newBuyerMode: false,
      newBuyer: {
        name: "",
        gstin: "",
        billingAddress: {
          line1: "",
          line2: "",
          area: "",
          city: "",
          state: "",
          stateCode: "",
          pin: "",
          country: "India",
        },
      },
      invoiceDate: "",
      reverseCharge: false,
      otherDetails: {
        purchaseOrderNumber: "",
        purchaseOrderDate: "",
        placeOfSupply: "",
        timeOfSupply: "",
        grNumber: "",
        grDate: "",
        vehicleNumber: "",
        transport: "",
      },
      lineItems: [],
      discount: "0",
      otherCharges: "0",
      taxMode: "intraState",
      cgstRate: "0",
      sgstRate: "0",
      igstRate: "0",
    };
    const draftResponse = await postJson("/api/client/bills/drafts", emptyDraft, clientCookie);
    expect(draftResponse.status).toBe(201);
    const savedDraft = await draftResponse.json() as { bill: { id: string; billNumber: null } };
    expect(savedDraft.bill.billNumber).toBeNull();
    expect(await BillCounter.countDocuments({ clientId })).toBe(0);

    const draftDetail = await fetch(`${baseUrl}/api/client/bills/${savedDraft.bill.id}`, {
      headers: { Cookie: clientCookie },
    });
    await expect(draftDetail.json()).resolves.toMatchObject({
      bill: { id: savedDraft.bill.id, billNumber: null, status: "draft", draftData: { lineItems: [] } },
    });
    const draftList = await fetch(`${baseUrl}/api/client/bills?status=draft`, {
      headers: { Cookie: clientCookie },
    });
    await expect(draftList.json()).resolves.toMatchObject({
      bills: [{ id: savedDraft.bill.id, billNumber: null, status: "draft" }],
    });

    const invalidDraftGeneration = await postJson(
      `/api/client/bills/${savedDraft.bill.id}/generate`,
      { ...billInput, buyerId: undefined, lineItems: [] },
      clientCookie,
    );
    expect(invalidDraftGeneration.status).toBe(400);
    const missingDraftInvoiceNumber = await postJson(
      `/api/client/bills/${savedDraft.bill.id}/generate`,
      { ...billInput, billNumber: "" },
      clientCookie,
    );
    expect(missingDraftInvoiceNumber.status).toBe(400);
    expect(await BillCounter.countDocuments({ clientId })).toBe(0);

    const updatedDraftResponse = await fetch(`${baseUrl}/api/client/bills/${savedDraft.bill.id}/draft`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: clientCookie,
      },
      body: JSON.stringify({
        ...emptyDraft,
        buyerId,
        invoiceDate: billInput.invoiceDate,
        lineItems: billInput.lineItems.map((line) => ({ ...line, customUnit: "" })),
      }),
    });
    expect(updatedDraftResponse.status).toBe(200);
    const generatedDraftResponse = await postJson(
      `/api/client/bills/${savedDraft.bill.id}/generate`,
      billInput,
      clientCookie,
    );
    expect(generatedDraftResponse.status).toBe(200);
    await expect(generatedDraftResponse.json()).resolves.toMatchObject({
      bill: { id: savedDraft.bill.id, billNumber: "INV/2026-27/0001", currentVersion: 1 },
    });
    expect(await BillVersion.countDocuments({ billId: savedDraft.bill.id, clientId })).toBe(1);
    expect(await BillCounter.countDocuments({ clientId })).toBe(0);

    const duplicateInvoiceNumber = await postJson("/api/client/bills", billInput, clientCookie);
    expect(duplicateInvoiceNumber.status).toBe(409);

    const futureYearDraftResponse = await postJson("/api/client/bills/drafts", {
      ...emptyDraft,
      buyerId,
      invoiceDate: "2027-04-01",
      lineItems: billInput.lineItems.map((line) => ({ ...line, customUnit: "" })),
    }, clientCookie);
    const futureYearDraft = await futureYearDraftResponse.json() as { bill: { id: string } };
    expect(futureYearDraftResponse.status).toBe(201);
    const futureYearBillResponse = await postJson(
      `/api/client/bills/${futureYearDraft.bill.id}/generate`,
      { ...billInput, billNumber: "FUTURE-001", invoiceDate: "2027-04-01" },
      clientCookie,
    );
    expect(futureYearBillResponse.status).toBe(200);
    await expect(futureYearBillResponse.json()).resolves.toMatchObject({
      bill: { billNumber: "FUTURE-001" },
    });

    const regularBillInput = { ...billInput, billNumber: "INV/2026-27/0002" };
    const billResponse = await postJson("/api/client/bills", regularBillInput, clientCookie);
    expect(billResponse.status).toBe(201);
    const createdBill = await billResponse.json() as {
      bill: { id: string; billNumber: string; snapshot: { totals: { grandTotal: string } } };
    };
    expect(createdBill.bill.billNumber).toBe("INV/2026-27/0002");
    const billId = createdBill.bill.id;
    expect(createdBill.bill.snapshot.totals.grandTotal).toBe("30.00");

    const companyUpdate = await fetch(`${baseUrl}/api/client/profile`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: clientCookie,
      },
      body: JSON.stringify({ tradeName: "Changed after bill" }),
    });
    expect(companyUpdate.status).toBe(200);

    const buyerUpdate = await fetch(`${baseUrl}/api/client/buyers/${buyerId}`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: clientCookie,
      },
      body: JSON.stringify({ name: "Renamed Buyer" }),
    });
    expect(buyerUpdate.status).toBe(200);

    const concurrentBills = await Promise.all([
      postJson("/api/client/bills", { ...billInput, billNumber: "INV/2026-27/0003" }, clientCookie),
      postJson("/api/client/bills", { ...billInput, billNumber: "INV/2026-27/0004" }, clientCookie),
    ]);
    expect(concurrentBills.map((item) => item.status)).toEqual([201, 201]);
    const concurrentNumbers = await Promise.all(
      concurrentBills.map(async (item) => (await item.json() as { bill: { billNumber: string } }).bill.billNumber),
    );
    expect(concurrentNumbers.sort()).toEqual(["INV/2026-27/0003", "INV/2026-27/0004"]);

    const updatedBillInput = {
      ...regularBillInput,
      lineItems: [{ ...billInput.lineItems[0], quantity: "3" }],
    };
    const updatePreview = await postJson(
      `/api/client/bills/${billId}/preview`,
      updatedBillInput,
      clientCookie,
    );
    expect(updatePreview.status).toBe(200);
    await expect(updatePreview.json()).resolves.toMatchObject({
      snapshot: {
        company: { tradeName: "Updated Company" },
        buyer: { name: "Acme Supplies" },
        totals: { grandTotal: "36.00" },
      },
    });
    const updatePreviewPdf = await postJson(
      `/api/client/bills/${billId}/preview/pdf`,
      updatedBillInput,
      clientCookie,
    );
    expect(updatePreviewPdf.status).toBe(200);
    expect(Buffer.from(await updatePreviewPdf.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");

    const billUpdate = await fetch(`${baseUrl}/api/client/bills/${billId}`, {
      method: "PATCH",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: clientCookie,
      },
      body: JSON.stringify({
        summary: "Quantity corrected",
        bill: updatedBillInput,
      }),
    });
    expect(billUpdate.status).toBe(200);
    await expect(billUpdate.json()).resolves.toMatchObject({
      bill: { currentVersion: 2, snapshot: { company: { tradeName: "Updated Company" }, buyer: { name: "Acme Supplies" } } },
    });

    const historicalBill = await fetch(`${baseUrl}/api/client/bills/${billId}?version=1`, {
      headers: { Cookie: clientCookie },
    });
    await expect(historicalBill.json()).resolves.toMatchObject({
      bill: {
        selectedVersion: 1,
        snapshot: {
          company: { tradeName: "Updated Company" },
          buyer: { name: "Acme Supplies" },
          lineItems: [{ quantity: "2.5" }],
        },
      },
    });

    const versions = await fetch(`${baseUrl}/api/client/bills/${billId}/versions`, {
      headers: { Cookie: clientCookie },
    });
    await expect(versions.json()).resolves.toMatchObject({
      versions: [{ versionNumber: 2 }, { versionNumber: 1 }],
    });

    const pdfPreview = await fetch(`${baseUrl}/api/client/bills/${billId}/pdf?version=1`, {
      headers: { Cookie: clientCookie },
    });
    expect(pdfPreview.status).toBe(200);
    expect(pdfPreview.headers.get("content-type")).toContain("application/pdf");
    expect(Buffer.from(await pdfPreview.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");

    const pdfDownload = await fetch(`${baseUrl}/api/client/bills/${billId}/pdf/download?version=1`, {
      headers: { Cookie: clientCookie },
    });
    expect(pdfDownload.headers.get("content-disposition")).toContain("attachment");

    const printInitiated = await postJson(
      `/api/client/bills/${billId}/print`,
      { version: 1 },
      clientCookie,
    );
    expect(printInitiated.status).toBe(204);

    const linkedBuyerDelete = await fetch(`${baseUrl}/api/client/buyers/${buyerId}`, {
      method: "DELETE",
      headers: { Origin: origin, Cookie: clientCookie },
    });
    expect(linkedBuyerDelete.status).toBe(409);

    const crossClientBill = await fetch(`${baseUrl}/api/client/bills/${billId}`, {
      headers: { Cookie: secondClientCookie },
    });
    expect(crossClientBill.status).toBe(404);
    const crossClientBillDelete = await fetch(`${baseUrl}/api/client/bills/${billId}`, {
      method: "DELETE",
      headers: { Origin: origin, Cookie: secondClientCookie },
    });
    expect(crossClientBillDelete.status).toBe(404);
    expect(await Bill.exists({ _id: billId, clientId })).toBeTruthy();

    const dashboard = await fetch(`${baseUrl}/api/client/dashboard`, {
      headers: { Cookie: clientCookie },
    });
    await expect(dashboard.json()).resolves.toMatchObject({ totalBills: 5, billsThisMonth: 5 });

    const deleteBillResponse = await fetch(`${baseUrl}/api/client/bills/${billId}`, {
      method: "DELETE",
      headers: { Origin: origin, Cookie: clientCookie },
    });
    expect(deleteBillResponse.status).toBe(204);
    expect(await Bill.exists({ _id: billId, clientId })).toBeFalsy();
    expect(await BillVersion.countDocuments({ billId, clientId })).toBe(0);
    expect(await AuditLog.exists({ clientId, entityId: billId, action: "client.bill.deleted" })).toBeTruthy();

    const billsAfterDelete = await fetch(`${baseUrl}/api/client/bills`, {
      headers: { Cookie: clientCookie },
    });
    const remainingBills = await billsAfterDelete.json() as { bills: Array<{ id: string }> };
    expect(remainingBills.bills.some((bill) => bill.id === billId)).toBe(false);

    const deletedBillDetail = await fetch(`${baseUrl}/api/client/bills/${billId}`, {
      headers: { Cookie: clientCookie },
    });
    expect(deletedBillDetail.status).toBe(404);
    const deletedBillPdf = await fetch(`${baseUrl}/api/client/bills/${billId}/pdf`, {
      headers: { Cookie: clientCookie },
    });
    expect(deletedBillPdf.status).toBe(404);

    const dashboardAfterDelete = await fetch(`${baseUrl}/api/client/dashboard`, {
      headers: { Cookie: clientCookie },
    });
    await expect(dashboardAfterDelete.json()).resolves.toMatchObject({ totalBills: 4, billsThisMonth: 4 });

    const deniedOverview = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: clientCookie },
    });
    expect(deniedOverview.status).toBe(403);

    const freezeResponse = await postJson(
      `/api/admin/clients/${clientId}/freeze`,
      { reason: "Integration test" },
      adminCookie,
    );
    expect(freezeResponse.status).toBe(200);

    const clientMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: clientCookie },
    });
    expect(clientMe.status).toBe(403);
    await expect(clientMe.json()).resolves.toMatchObject({
      error: { code: "ACCOUNT_FROZEN" },
    });

    const clientRefresh = await postJson("/api/auth/refresh", {}, clientCookie);
    expect(clientRefresh.status).toBe(403);
    const adminRefresh = await postJson("/api/auth/refresh", {}, adminCookie);
    expect(adminRefresh.status).toBe(204);
    const rotatedAdminCookie = sessionCookie(adminRefresh);
    expect(rotatedAdminCookie).not.toBe(adminCookie);

    const replayedRefresh = await postJson("/api/auth/refresh", {}, adminCookie);
    expect(replayedRefresh.status).toBe(401);

    const logout = await postJson("/api/auth/logout", {}, rotatedAdminCookie);
    expect(logout.status).toBe(204);
    const afterLogout = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: rotatedAdminCookie },
    });
    expect(afterLogout.status).toBe(401);

    expect(await AuditLog.countDocuments({ action: "admin.client.created" })).toBe(2);
    expect(await AuditLog.countDocuments({ action: "admin.client.updated" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "admin.client.password_reset" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "admin.client.frozen" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "client.onboarding.completed" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "client.buyer.created" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "client.bill.generated" })).toBe(5);
    expect(await AuditLog.countDocuments({ action: "client.bill.draft_saved" })).toBe(3);
    expect(await AuditLog.countDocuments({ action: "client.bill.edited" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "client.bill.pdf_downloaded" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "client.bill.print_initiated" })).toBe(1);
  }, 30_000);
});
