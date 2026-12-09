import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { AuditLog } from "../../models/AuditLog.js";
import { Client } from "../../models/Client.js";
import { User } from "../../models/User.js";

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i).nullable();
const emailSchema = z.union([z.literal(""), z.string().trim().email().max(254)]);
const contactSchema = z.object({
  _id: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  name: z.string().trim().min(1).max(120),
  designation: z.string().trim().max(120).default(""),
  phone: z.string().trim().max(32).default(""),
  email: emailSchema.default(""),
  contactType: z.enum(["primary", "accounts", "sales", "other"]).default("primary"),
  isDefault: z.boolean().default(false),
}).strict();
const addressSchema = z.object({
  _id: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  label: z.string().trim().min(1).max(80),
  type: z.enum(["registered", "factory", "warehouse", "billing", "dispatch", "other"]),
  line1: z.string().trim().min(1).max(160),
  line2: z.string().trim().max(160).default(""),
  area: z.string().trim().max(100).default(""),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  stateCode: z.string().trim().max(4).default(""),
  pin: z.string().trim().max(12).default(""),
  country: z.string().trim().max(80).default("India"),
  isDefault: z.boolean().default(false),
}).strict();
const gstRegistrationSchema = z.object({
  _id: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  gstin: z.string().trim().regex(/^[a-z\d]{15}$/i),
  state: z.string().trim().min(1).max(100),
  stateCode: z.string().trim().min(1).max(4),
  addressId: objectIdSchema.default(null),
  registrationType: z.string().trim().max(40).default(""),
  isActive: z.boolean().default(true),
  isDefault: z.boolean().default(false),
}).strict();
const preferencesSchema = z.object({
  billPrefix: z.string().trim().regex(/^[A-Za-z0-9-]{1,16}$/).optional(),
  startingSequence: z.number().int().min(1).max(1_000_000_000).optional(),
  defaultPaymentTerms: z.string().trim().max(500).optional(),
  termsAndConditions: z.string().trim().max(4000).optional(),
  showLogo: z.boolean().optional(),
  showSignature: z.boolean().optional(),
  showCompanyStamp: z.boolean().optional(),
  defaultAddressId: objectIdSchema.optional(),
  defaultGstRegistrationId: objectIdSchema.optional(),
}).strict();
const bankDetailsSchema = z.object({
  bankName: z.string().trim().max(160).default(""),
  branch: z.string().trim().max(160).default(""),
  accountNumber: z.string().trim().max(40).default(""),
  ifsc: z.string().trim().max(20).default(""),
}).strict();
const profileSchema = z.object({
  legalName: z.string().trim().min(1).max(160).optional(),
  tradeName: z.string().trim().max(160).optional(),
  businessDescription: z.string().trim().max(1000).optional(),
  companyEmail: emailSchema.optional(),
  website: z.union([z.literal(""), z.string().url().max(2048)]).optional(),
  contacts: z.array(contactSchema).max(20).optional(),
  addresses: z.array(addressSchema).max(50).optional(),
  gstRegistrations: z.array(gstRegistrationSchema).max(20).optional(),
  invoicePreferences: preferencesSchema.optional(),
  bankDetails: bankDetailsSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "at least one field is required");

function hasOneDefaultAtMost(items: Array<{ isDefault?: boolean }>): boolean {
  return items.filter((item) => item.isDefault).length <= 1;
}

function normalizedDefault<T extends { isDefault?: boolean }>(items: T[]): T[] {
  if (items.length === 0 || items.some((item) => item.isDefault)) return items;
  return items.map((item, index) => ({ ...item, isDefault: index === 0 }));
}

function validImageDataUrl(value: string): boolean {
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z\d+/]+={0,2})$/.exec(value);
  if (!match) return false;
  const image = Buffer.from(match[2], "base64");
  if (image.length === 0 || image.length > 512 * 1024) return false;
  if (match[1] === "png") return image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return image[0] === 255 && image[1] === 216 && image[2] === 255;
}

export const profileRouter = Router();

profileRouter.get("/", async (request, response) => {
  const client = await Client.findById(request.user!.clientId).lean();
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Company profile was not found." } });
    return;
  }
  response.json({ profile: client });
});

profileRouter.patch("/", async (request, response) => {
  const parsed = profileSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Company profile details are invalid." } });
    return;
  }

  const changes = parsed.data;
  if (changes.contacts && !hasOneDefaultAtMost(changes.contacts)) {
    response.status(400).json({ error: { code: "INVALID_DEFAULT", message: "Choose at most one default contact." } });
    return;
  }
  if (changes.addresses && !hasOneDefaultAtMost(changes.addresses)) {
    response.status(400).json({ error: { code: "INVALID_DEFAULT", message: "Choose at most one default address." } });
    return;
  }
  if (changes.gstRegistrations && !hasOneDefaultAtMost(changes.gstRegistrations)) {
    response.status(400).json({ error: { code: "INVALID_DEFAULT", message: "Choose at most one default GST registration." } });
    return;
  }

  const client = await Client.findById(request.user!.clientId);
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Company profile was not found." } });
    return;
  }

  const nextAddresses = changes.addresses
    ? changes.addresses.map((address) => ({ ...address, _id: address._id ?? new mongoose.Types.ObjectId().toString() }))
    : client.addresses;
  const nextRegistrations = changes.gstRegistrations
    ? changes.gstRegistrations.map((registration) => ({
        ...registration,
        _id: registration._id ?? new mongoose.Types.ObjectId().toString(),
      }))
    : client.gstRegistrations;
  const preferenceChanges = changes.invoicePreferences ?? {};
  let nextDefaultAddress = preferenceChanges.defaultAddressId === undefined
    ? client.invoicePreferences.defaultAddressId
    : preferenceChanges.defaultAddressId;
  let nextDefaultRegistration = preferenceChanges.defaultGstRegistrationId === undefined
    ? client.invoicePreferences.defaultGstRegistrationId
    : preferenceChanges.defaultGstRegistrationId;
  const defaultAddressExists = (id: unknown) =>
    Boolean(id && nextAddresses.some((address) => address._id?.toString() === id.toString()));
  const defaultRegistrationExists = (id: unknown) =>
    Boolean(id && nextRegistrations.some((registration) =>
      registration._id?.toString() === id.toString() && registration.isActive));
  const addressIds = new Set(
    nextAddresses.map((address) => address._id?.toString()).filter((id): id is string => Boolean(id)),
  );
  if (nextRegistrations.some((registration) => registration.addressId && !addressIds.has(registration.addressId.toString()))) {
    response.status(400).json({ error: { code: "INVALID_ADDRESS", message: "GST registrations must reference an address in this company profile." } });
    return;
  }
  if (
    changes.addresses
    && !defaultAddressExists(nextDefaultAddress)
    && preferenceChanges.defaultAddressId === undefined
  ) {
    nextDefaultAddress = nextAddresses.find((address) => address.isDefault)?._id ?? null;
  }
  if (
    changes.gstRegistrations
    && !defaultRegistrationExists(nextDefaultRegistration)
    && preferenceChanges.defaultGstRegistrationId === undefined
  ) {
    nextDefaultRegistration = nextRegistrations.find((registration) => registration.isDefault && registration.isActive)?._id ?? null;
  }
  if (
    nextDefaultAddress
    && !defaultAddressExists(nextDefaultAddress)
  ) {
    response.status(400).json({ error: { code: "INVALID_DEFAULT", message: "Default address must belong to this company." } });
    return;
  }
  if (
    nextDefaultRegistration
    && !defaultRegistrationExists(nextDefaultRegistration)
  ) {
    response.status(400).json({ error: { code: "INVALID_DEFAULT", message: "Default GST registration must be active and belong to this company." } });
    return;
  }

  const { contacts, addresses, gstRegistrations, invoicePreferences, ...companyFields } = changes;
  Object.assign(client, companyFields);
  if (contacts) client.set("contacts", normalizedDefault(contacts));
  if (addresses) {
    const normalizedAddresses = normalizedDefault(nextAddresses);
    client.set("addresses", normalizedAddresses);
    client.set("invoicePreferences.defaultAddressId", nextDefaultAddress);
  }
  if (gstRegistrations) {
    client.set("gstRegistrations", normalizedDefault(nextRegistrations));
    client.set("invoicePreferences.defaultGstRegistrationId", nextDefaultRegistration);
  }
  if (invoicePreferences) Object.assign(client.invoicePreferences, invoicePreferences);
  await client.save();

  const fields = Object.keys(changes);
  const actions = [
    ...(fields.some((field) => ["legalName", "tradeName", "businessDescription", "companyEmail", "website", "invoicePreferences"].includes(field))
      ? ["client.profile.updated"]
      : []),
    ...(contacts ? ["client.contacts.updated"] : []),
    ...(addresses ? ["client.addresses.updated"] : []),
    ...(gstRegistrations ? ["client.gst-registrations.updated"] : []),
  ];
  await Promise.all(actions.map((action) => AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId: client.id,
    action,
    entityType: "Client",
    entityId: client._id,
    details: { fields },
  })));

  response.json({ profile: client });
});

profileRouter.post("/onboarding/complete", async (request, response) => {
  const client = await Client.findById(request.user!.clientId);
  const user = await User.findById(request.user!.id);
  if (!client || !user) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Company account was not found." } });
    return;
  }
  const hasDefaultContact = client.contacts.some((contact) => contact.isDefault);
  const hasDefaultAddress = client.addresses.some((address) => address.isDefault);
  const bank = client.bankDetails;
  const hasBankDetails = Boolean(bank?.bankName && bank.branch && bank.accountNumber && bank.ifsc);
  if (!client.legalName || !hasDefaultContact || !hasDefaultAddress || !hasBankDetails) {
    response.status(400).json({
      error: {
        code: "ONBOARDING_INCOMPLETE",
        message: "Add a legal company name, default contact, default address, and complete bank details before completing setup.",
      },
    });
    return;
  }

  user.onboardingCompleted = true;
  await user.save();
  await AuditLog.create({
    actorUserId: user._id,
    actorRole: "client",
    clientId: client.id,
    action: "client.onboarding.completed",
    entityType: "Client",
    entityId: client._id,
  });
  response.json({ onboardingCompleted: true });
});

profileRouter.put("/logo", async (request, response) => {
  const parsed = z.object({ imageDataUrl: z.string().max(700_000) }).strict().safeParse(request.body);
  if (!parsed.success || !validImageDataUrl(parsed.data.imageDataUrl)) {
    response.status(400).json({
      error: { code: "INVALID_LOGO", message: "Logo must be a PNG or JPEG image up to 512 KB." },
    });
    return;
  }

  const client = await Client.findByIdAndUpdate(
    request.user!.clientId,
    { $set: { logoDataUrl: parsed.data.imageDataUrl } },
    { new: true, runValidators: true },
  ).select("_id");
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Company profile was not found." } });
    return;
  }
  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId: client.id,
    action: "client.logo.updated",
    entityType: "Client",
    entityId: client._id,
  });
  response.status(204).end();
});

profileRouter.delete("/logo", async (request, response) => {
  const client = await Client.findByIdAndUpdate(
    request.user!.clientId,
    { $set: { logoDataUrl: "" } },
    { new: true },
  ).select("_id");
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Company profile was not found." } });
    return;
  }
  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "client",
    clientId: client.id,
    action: "client.logo.deleted",
    entityType: "Client",
    entityId: client._id,
  });
  response.status(204).end();
});
