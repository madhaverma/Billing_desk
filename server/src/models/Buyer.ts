import { Schema, model } from "mongoose";

const addressSchema = new Schema(
  {
    line1: { type: String, trim: true, maxlength: 160, default: "" },
    line2: { type: String, trim: true, maxlength: 160, default: "" },
    area: { type: String, trim: true, maxlength: 100, default: "" },
    city: { type: String, trim: true, maxlength: 100, default: "" },
    state: { type: String, trim: true, maxlength: 100, default: "" },
    stateCode: { type: String, trim: true, maxlength: 4, default: "" },
    pin: { type: String, trim: true, maxlength: 12, default: "" },
    country: { type: String, trim: true, maxlength: 80, default: "India" },
  },
  { _id: false },
);

const buyerSchema = new Schema(
  {
    clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    normalizedName: { type: String, required: true, lowercase: true, trim: true },
    contactPerson: { type: String, trim: true, maxlength: 120, default: "" },
    gstin: { type: String, trim: true, uppercase: true, maxlength: 15, default: "" },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: "" },
    phone: { type: String, trim: true, maxlength: 32, default: "" },
    billingAddress: { type: addressSchema, default: () => ({}) },
    shippingAddress: { type: addressSchema, default: () => ({}) },
    state: { type: String, trim: true, maxlength: 100, default: "" },
    stateCode: { type: String, trim: true, maxlength: 4, default: "" },
    pin: { type: String, trim: true, maxlength: 12, default: "" },
    notes: { type: String, trim: true, maxlength: 2000, default: "" },
  },
  { timestamps: true },
);

buyerSchema.index({ clientId: 1, normalizedName: 1 }, { unique: true });
buyerSchema.index({ clientId: 1, createdAt: -1 });

export const Buyer = model("Buyer", buyerSchema);
