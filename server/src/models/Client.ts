import { Schema, model } from "mongoose";

const contactSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  designation: { type: String, trim: true, maxlength: 120, default: "" },
  phone: { type: String, trim: true, maxlength: 32, default: "" },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, default: "" },
  contactType: { type: String, enum: ["primary", "accounts", "sales", "other"], default: "primary" },
  isDefault: { type: Boolean, default: false },
});

const addressSchema = new Schema({
  label: { type: String, required: true, trim: true, maxlength: 80 },
  type: { type: String, required: true, enum: ["registered", "factory", "warehouse", "billing", "dispatch", "other"] },
  line1: { type: String, required: true, trim: true, maxlength: 160 },
  line2: { type: String, trim: true, maxlength: 160, default: "" },
  area: { type: String, trim: true, maxlength: 100, default: "" },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  state: { type: String, required: true, trim: true, maxlength: 100 },
  stateCode: { type: String, trim: true, maxlength: 4, default: "" },
  pin: { type: String, trim: true, maxlength: 12, default: "" },
  country: { type: String, trim: true, maxlength: 80, default: "India" },
  isDefault: { type: Boolean, default: false },
});

const gstRegistrationSchema = new Schema({
  gstin: { type: String, required: true, trim: true, uppercase: true, maxlength: 15 },
  state: { type: String, required: true, trim: true, maxlength: 100 },
  stateCode: { type: String, required: true, trim: true, maxlength: 4 },
  addressId: { type: Schema.Types.ObjectId, default: null },
  registrationType: { type: String, trim: true, maxlength: 40, default: "" },
  isActive: { type: Boolean, default: true },
  isDefault: { type: Boolean, default: false },
});

const invoicePreferencesSchema = new Schema(
  {
    billPrefix: { type: String, trim: true, maxlength: 16, default: "INV" },
    startingSequence: { type: Number, min: 1, default: 1 },
    defaultPaymentTerms: { type: String, trim: true, maxlength: 500, default: "" },
    termsAndConditions: { type: String, trim: true, maxlength: 4000, default: "" },
    showLogo: { type: Boolean, default: true },
    showSignature: { type: Boolean, default: true },
    showCompanyStamp: { type: Boolean, default: true },
    defaultAddressId: { type: Schema.Types.ObjectId, default: null },
    defaultGstRegistrationId: { type: Schema.Types.ObjectId, default: null },
  },
  { _id: false },
);

const bankDetailsSchema = new Schema(
  {
    bankName: { type: String, trim: true, maxlength: 160, default: "" },
    branch: { type: String, trim: true, maxlength: 160, default: "" },
    accountNumber: { type: String, trim: true, maxlength: 40, default: "" },
    ifsc: { type: String, trim: true, uppercase: true, maxlength: 20, default: "" },
  },
  { _id: false },
);

const clientSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    legalName: { type: String, trim: true, maxlength: 160, default: "" },
    tradeName: { type: String, trim: true, maxlength: 160, default: "" },
    businessDescription: { type: String, trim: true, maxlength: 1000, default: "" },
    companyEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: "" },
    website: { type: String, trim: true, maxlength: 2048, default: "" },
    logoDataUrl: { type: String, maxlength: 700_000, default: "" },
    contacts: { type: [contactSchema], default: [] },
    addresses: { type: [addressSchema], default: [] },
    gstRegistrations: { type: [gstRegistrationSchema], default: [] },
    invoicePreferences: { type: invoicePreferencesSchema, default: () => ({}) },
    bankDetails: { type: bankDetailsSchema, default: () => ({}) },
    isFrozen: { type: Boolean, default: false, required: true },
    frozenAt: { type: Date, default: null },
    frozenReason: { type: String, trim: true, maxlength: 500, default: "" },
    frozenBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

export const Client = model("Client", clientSchema);
