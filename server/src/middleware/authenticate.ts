import type { RequestHandler } from "express";
import { Client } from "../models/Client.js";
import { RefreshSession } from "../models/RefreshSession.js";
import { User } from "../models/User.js";
import { ACCESS_COOKIE } from "../security/cookies.js";
import { verifySessionToken } from "../security/tokens.js";
import type { UserRole } from "../types/identity.js";

type AuthConfig = {
  accessTokenSecret: string;
};

export function authenticate(config: AuthConfig): RequestHandler {
  return async (request, response, next) => {
    const token = request.cookies?.[ACCESS_COOKIE];
    if (typeof token !== "string") {
      response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication required." } });
      return;
    }

    const claims = verifySessionToken(token, config.accessTokenSecret);
    if (!claims) {
      response.status(401).json({ error: { code: "INVALID_SESSION", message: "Please sign in again." } });
      return;
    }

    const [user, session] = await Promise.all([
      User.findById(claims.userId).select("_id role clientId isActive mustChangePassword").lean(),
      RefreshSession.findOne({
        _id: claims.sessionId,
        userId: claims.userId,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }).select("_id").lean(),
    ]);

    if (!user || !session || !user.isActive) {
      response.status(401).json({ error: { code: "INVALID_SESSION", message: "Please sign in again." } });
      return;
    }

    if (user.role !== "admin" && user.role !== "client") {
      response.status(403).json({ error: { code: "INVALID_ROLE", message: "This account role is not supported." } });
      return;
    }

    const role: UserRole = user.role;
    const clientId = user.clientId?.toString() ?? null;

    if (role === "client") {
      if (!clientId) {
        response.status(403).json({ error: { code: "CLIENT_UNAVAILABLE", message: "Client account is not configured." } });
        return;
      }

      const client = await Client.findById(clientId).select("isFrozen").lean();
      if (!client) {
        response.status(403).json({ error: { code: "CLIENT_UNAVAILABLE", message: "Client account is not configured." } });
        return;
      }

      if (client.isFrozen) {
        response.status(403).json({ error: { code: "ACCOUNT_FROZEN", message: "Your account is frozen. Please contact the administrator." } });
        return;
      }
    }

    request.user = {
      id: user._id.toString(),
      role,
      clientId,
      sessionId: claims.sessionId,
      mustChangePassword: user.mustChangePassword ?? false,
    };
    next();
  };
}
