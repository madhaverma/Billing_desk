import { z } from "zod";

const addressSchema = z.object({
  line1: z.string().trim().max(160).default(""),
  line2: z.string().trim().max(160).default(""),
  area: z.string().trim().max(100).default(""),
  city: z.string().trim().max(100).default(""),
  state: z.string().trim().max(100).default(""),
  stateCode: z.string().trim().max(4).default(""),
  pin: z.string().trim().max(12).default(""),
  country: z.string().trim().max(80).default("India"),
}).strict();
const emailSchema = z.union([z.literal(""), z.string().trim().email().max(254)]);

export const buyerInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  contactPerson: z.string().trim().max(120).default(""),
  gstin: z.string().trim().max(15).default(""),
  email: emailSchema.default(""),
  phone: z.string().trim().max(32).default(""),
  billingAddress: addressSchema.default(() => addressSchema.parse({})),
  shippingAddress: addressSchema.default(() => addressSchema.parse({})),
  state: z.string().trim().max(100).default(""),
  stateCode: z.string().trim().max(4).default(""),
  pin: z.string().trim().max(12).default(""),
  notes: z.string().trim().max(2000).default(""),
}).strict();

export const buyerPatchInputSchema = buyerInputSchema.partial().strict().refine(
  (value) => Object.keys(value).length > 0,
  "at least one field is required",
);
