import bcrypt from "bcryptjs";

const WORK_FACTOR = 12;
const MAX_BCRYPT_PASSWORD_BYTES = 72;

export async function hashPassword(password: string): Promise<string> {
  if (Buffer.byteLength(password, "utf8") > MAX_BCRYPT_PASSWORD_BYTES) {
    throw new RangeError("Password exceeds bcrypt's 72-byte input limit.");
  }

  return bcrypt.hash(password, WORK_FACTOR);
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  if (Buffer.byteLength(password, "utf8") > MAX_BCRYPT_PASSWORD_BYTES) {
    return Promise.resolve(false);
  }

  return bcrypt.compare(password, passwordHash);
}
