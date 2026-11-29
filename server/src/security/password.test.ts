import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password.js";
import { authCookieOptions } from "./cookies.js";
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifySessionToken,
} from "./tokens.js";

const secrets = {
  accessTokenSecret: "a".repeat(48),
  refreshTokenSecret: "b".repeat(48),
};

describe("authentication primitives", () => {
  it("hashes passwords and rejects a different password", async () => {
    const hash = await hashPassword("test-password-with-sufficient-length");

    await expect(verifyPassword("test-password-with-sufficient-length", hash)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password", hash)).resolves.toBe(false);
    expect(hash).not.toContain("test-password");
  });

  it("verifies password hashes created by the previous bcrypt implementation", async () => {
    const legacyHash = "$2b$04$0qp8r6Af9A1QzcdzXnJQluA973ki.Zqww/yI5/SeR976dY3aZmQxy";

    await expect(verifyPassword("legacy-bcrypt-compatible-fixture", legacyHash)).resolves.toBe(true);
  });

  it("rejects passwords that bcrypt would silently truncate", async () => {
    await expect(hashPassword("a".repeat(73))).rejects.toThrow("72-byte");
    await expect(verifyPassword("a".repeat(73), "unused-hash")).resolves.toBe(false);
  });

  it("binds tokens to their intended secret and session", () => {
    const claims = { userId: "user-1", sessionId: "session-1" };
    const accessToken = signAccessToken(claims, secrets);
    const refreshToken = signRefreshToken(claims, secrets);
    const rotatedRefreshToken = signRefreshToken(claims, secrets);

    expect(verifySessionToken(accessToken, secrets.accessTokenSecret)).toEqual(claims);
    expect(verifySessionToken(refreshToken, secrets.accessTokenSecret)).toBeNull();
    expect(verifySessionToken(refreshToken, secrets.refreshTokenSecret)).toEqual(claims);
    expect(rotatedRefreshToken).not.toBe(refreshToken);
    expect(hashToken(refreshToken)).not.toBe(refreshToken);
  });

  it("marks authentication cookies HttpOnly and confines them to the API", () => {
    expect(authCookieOptions(false)).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: "strict",
      path: "/api",
    });
    expect(authCookieOptions(true).secure).toBe(true);
  });
});
