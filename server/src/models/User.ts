import { Schema, model, type InferSchemaType } from "mongoose";

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    username: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      maxlength: 64,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["admin", "client"], required: true },
    clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
    isActive: { type: Boolean, default: true, required: true },
    onboardingCompleted: { type: Boolean, default: false, required: true },
    mustChangePassword: { type: Boolean, default: false, required: true },
  },
  { timestamps: true },
);

export type UserDocument = InferSchemaType<typeof userSchema>;
export const User = model("User", userSchema);
