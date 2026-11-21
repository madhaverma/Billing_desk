import { Schema, model } from "mongoose";

const billVersionSchema = new Schema(
  {
    billId: { type: Schema.Types.ObjectId, ref: "Bill", required: true },
    clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
    versionNumber: { type: Number, required: true, min: 1 },
    completeBillSnapshot: { type: Schema.Types.Mixed, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    changeSummary: { type: String, trim: true, maxlength: 500, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

billVersionSchema.index({ billId: 1, versionNumber: 1 }, { unique: true });
billVersionSchema.index({ clientId: 1, createdAt: -1 });

export const BillVersion = model("BillVersion", billVersionSchema);
