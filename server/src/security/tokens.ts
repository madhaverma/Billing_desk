import { createHash, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import type { JwtPayload, SignOptions } from "jsonwebtoken";

const ISSUER = "client-billing-api";
const AUDIENCE = "client-billing-web";

export const ACCESS_TOKEN_TTL_SECONDS = 5 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

type TokenSecrets = {
  accessTokenSecret: string;
  refreshTokenSecret: string;
};

type SessionClaims = {
  userId: string;
  sessionId: string;
};

function signSessionToken(
  claims: SessionClaims,
  secret: string,
  expiresIn: SignOptions["expiresIn"],
): string {
  return jwt.sign({ sid: claims.sessionId }, secret, {
    subject: claims.userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    jwtid: randomUUID(),
    expiresIn,
  });
}

export function signAccessToken(claims: SessionClaims, secrets: TokenSecrets): string {
  return signSessionToken(claims, secrets.accessTokenSecret, ACCESS_TOKEN_TTL_SECONDS);
}

export function signRefreshToken(claims: SessionClaims, secrets: TokenSecrets): string {
  return signSessionToken(claims, secrets.refreshTokenSecret, REFRESH_TOKEN_TTL_SECONDS);
}

export function verifySessionToken(token: string, secret: string): SessionClaims | null {
  try {
    const payload = jwt.verify(token, secret, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    }) as JwtPayload;

    if (typeof payload.sub !== "string" || typeof payload.sid !== "string") {
      return null;
    }

    return { userId: payload.sub, sessionId: payload.sid };
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return null;
    }

    throw error;
  }
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
