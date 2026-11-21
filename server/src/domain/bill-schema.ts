import { z } from "zod";
import { buyerInputSchema } from "./buyer-schema.js";

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

const decimalInputSchema = z.union([
  z.number().finite().nonnegative(),
  z.string(),
]).transform((value) => String(value)).pipe(
  z.string().regex(/^\d{1,12}(?:\.\d{1,4})?$/),
);
const taxRateSchema = decimalInputSchema.refine((value) => Number(value) <= 100, "tax rate cannot exceed 100%");
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
  (value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)),
  "date must be a valid calendar date",
);

const lineItemSchema = z.object({
  description: z.string().trim().min(1).max(240),
  hsnSac: z.string().trim().max(20).default(""),
  quantity: decimalInputSchema,
  uom: z.enum(["KGS", "PCS", "NOS", "MTR", "LTR", "BOX", "BAG", "TON", "CUSTOM"]),
  customUnit: z.string().trim().max(24).default(""),
  rate: decimalInputSchema,
}).strict().refine(
  (item) => item.uom !== "CUSTOM" || item.customUnit.length > 0,
  "custom unit is required when UOM is Custom",
);

const otherDetailsSchema = z.object({
  purchaseOrderNumber: z.string().trim().max(80).default(""),
  purchaseOrderDate: dateSchema.or(z.literal("")).default(""),
  placeOfSupply: z.string().trim().max(120).default(""),
  timeOfSupply: z.string().trim().max(80).default(""),
  grNumber: z.string().trim().max(80).default(""),
  grDate: dateSchema.or(z.literal("")).default(""),
  vehicleNumber: z.string().trim().max(40).default(""),
  transport: z.string().trim().max(120).default(""),
}).strict();

export const billInputSchema = z.object({
  billNumber: z.string().trim().max(80).optional(),
  buyerId: objectIdSchema.optional(),
  buyer: buyerInputSchema.optional(),
  invoiceDate: dateSchema.default(() => new Date().toISOString().slice(0, 10)),
  reverseCharge: z.boolean().default(false),
  companyAddressId: objectIdSchema.optional(),
  gstRegistrationId: objectIdSchema.optional(),
  otherDetails: otherDetailsSchema.default(() => otherDetailsSchema.parse({})),
  lineItems: z.array(lineItemSchema).min(1).max(100),
  discount: decimalInputSchema.default("0"),
  otherCharges: decimalInputSchema.default("0"),
  taxMode: z.enum(["intraState", "interState"]).default("intraState"),
  cgstRate: taxRateSchema.default("0"),
  sgstRate: taxRateSchema.default("0"),
  igstRate: taxRateSchema.default("0"),
}).strict().superRefine((value, context) => {
  if (!value.buyerId && !value.buyer) {
    context.addIssue({
      code: "custom",
      path: ["buyer"],
      message: "Select a saved buyer or provide new buyer details.",
    });
  }
  if (
    value.buyer
    && (!value.buyer.billingAddress.line1 || !value.buyer.billingAddress.city || !value.buyer.billingAddress.state)
  ) {
    context.addIssue({
      code: "custom",
      path: ["buyer", "billingAddress"],
      message: "A buyer billing address with address line 1, city, and state is required.",
    });
  }
});

const draftDateSchema = z.string().max(10).refine(
  (value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value),
);
const draftAddressSchema = z.object({
  line1: z.string().max(160),
  line2: z.string().max(160),
  area: z.string().max(100),
  city: z.string().max(100),
  state: z.string().max(100),
  stateCode: z.string().max(4),
  pin: z.string().max(12),
  country: z.string().max(80),
}).strict();
const draftBuyerSchema = z.object({
  name: z.string().max(160),
  gstin: z.string().max(15),
  billingAddress: draftAddressSchema,
}).strict();
const draftLineItemSchema = z.object({
  description: z.string().max(240),
  hsnSac: z.string().max(20),
  quantity: z.string().max(32),
  uom: z.enum(["KGS", "PCS", "NOS", "MTR", "LTR", "BOX", "BAG", "TON", "CUSTOM"]),
  customUnit: z.string().max(24),
  rate: z.string().max(32),
}).strict();
const draftOtherDetailsSchema = z.object({
  purchaseOrderNumber: z.string().max(80),
  purchaseOrderDate: draftDateSchema,
  placeOfSupply: z.string().max(120),
  timeOfSupply: z.string().max(80),
  grNumber: z.string().max(80),
  grDate: draftDateSchema,
  vehicleNumber: z.string().max(40),
  transport: z.string().max(120),
}).strict();

export const billDraftSchema = z.object({
  billNumber: z.string().trim().max(80),
  buyerId: z.union([z.literal(""), objectIdSchema]),
  newBuyerMode: z.boolean(),
  newBuyer: draftBuyerSchema,
  invoiceDate: draftDateSchema,
  reverseCharge: z.boolean(),
  companyAddressId: objectIdSchema.optional(),
  gstRegistrationId: objectIdSchema.optional(),
  otherDetails: draftOtherDetailsSchema,
  lineItems: z.array(draftLineItemSchema).max(100),
  discount: z.string().max(32),
  otherCharges: z.string().max(32),
  taxMode: z.enum(["intraState", "interState"]),
  cgstRate: z.string().max(32),
  sgstRate: z.string().max(32),
  igstRate: z.string().max(32),
}).strict();

export type BillInput = z.output<typeof billInputSchema>;
