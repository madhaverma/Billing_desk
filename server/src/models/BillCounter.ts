import { Schema, model } from "mongoose";

const billCounterSchema = new Schema(
  {
    clientId: { type: Schema.Types.ObjectId, ref: "Client", required: true },
    financialYear: { type: String, required: true, maxlength: 9 },
    prefix: { type: String, required: true, maxlength: 16 },
    startingSequence: { type: Number, required: true, min: 1 },
    lastSequence: { type: Number, required: true, min: 0, default: 0 },
  },
  { timestamps: true },
);

billCounterSchema.index({ clientId: 1, financialYear: 1 }, { unique: true });

export const BillCounter = model("BillCounter", billCounterSchema);
