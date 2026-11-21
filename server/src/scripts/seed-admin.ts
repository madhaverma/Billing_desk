import "dotenv/config";
import mongoose from "mongoose";
import { z } from "zod";
import { User } from "../models/User.js";
import { hashPassword } from "../security/password.js";

const seedSchema = z.object({
  MONGODB_URI: z.string().min(1),
  ADMIN_NAME: z.string().trim().min(1).max(120),
  ADMIN_EMAIL: z.string().trim().email().max(254),
  ADMIN_PASSWORD: z.string().min(12).max(72).refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "must be no more than 72 UTF-8 bytes for bcrypt",
  ),
});

const seedConfig = seedSchema.parse(process.env);

async function seedAdmin(): Promise<void> {
  await mongoose.connect(seedConfig.MONGODB_URI);
  const email = seedConfig.ADMIN_EMAIL.toLowerCase();
  const existing = await User.findOne({ $or: [{ email }, { role: "admin" }] }).select("_id");

  if (existing) {
    throw new Error("An account with this email or an Admin account already exists; no changes were made.");
  }

  await User.create({
    name: seedConfig.ADMIN_NAME,
    email,
    passwordHash: await hashPassword(seedConfig.ADMIN_PASSWORD),
    role: "admin",
    clientId: null,
    isActive: true,
    onboardingCompleted: true,
  });

  console.info("Admin account created. Keep the seed credentials private and remove them from the environment.");
}

seedAdmin()
  .catch((error: unknown) => {
    console.error("Unable to create Admin account", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
