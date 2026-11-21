import { Schema, model } from "mongoose";

const billSchema = new Schema(
  {
    clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
    buyerId: { type: Schema.Types.ObjectId, ref: "Buyer", default: null },
    billNumber: { type: String, required: true, trim: true, maxlength: 80 },
    financialYear: { type: String, required: true, maxlength: 9 },
    sequenceNumber: { type: Number, min: 1 },
    currentVersion: { type: Number, required: true, min: 1, default: 1 },
    currentSnapshot: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ["draft", "issued", "void"], default: "issued", required: true },
    draftData: { type: Schema.Types.Mixed, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

billSchema.index({ clientId: 1, billNumber: 1 }, { unique: true });
billSchema.index({ clientId: 1, createdAt: -1 });
billSchema.index({ clientId: 1, buyerId: 1 });

export const Bill = model("Bill", billSchema);
