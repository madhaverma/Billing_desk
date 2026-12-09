import mongoose from "mongoose";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { config } from "../config.js";
import { AuditLog } from "../models/AuditLog.js";
import { Client } from "../models/Client.js";
import { RefreshSession } from "../models/RefreshSession.js";
import { User } from "../models/User.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorize.js";
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from "../security/cookies.js";
import { hashPassword, verifyPassword } from "../security/password.js";
import {
  hashToken,
  REFRESH_TOKEN_TTL_SECONDS,
  signAccessToken,
  signRefreshToken,
  verifySessionToken,
} from "../security/tokens.js";

const credentialsSchema = z.object({
  login: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(72).refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "password exceeds bcrypt's 72-byte limit",
  ),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(72).refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "password exceeds bcrypt's 72-byte limit",
  ),
  newPassword: z.string().min(12).max(72).refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "password exceeds bcrypt's 72-byte limit",
  ),
}).strict();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

export const authRouter = Router();

authRouter.post("/login", loginLimiter, async (request, response) => {
  const parsed = credentialsSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Enter a valid email or username and password." } });
    return;
  }

  const login = parsed.data.login.toLowerCase();
  const user = await User.findOne({
    $or: [{ email: login }, { username: login }],
  }).select("+passwordHash");

  if (!user || !user.isActive || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    response.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Email/username or password is incorrect." } });
    return;
  }

  if (user.role !== "admin" && user.role !== "client") {
    response.status(403).json({ error: { code: "INVALID_ROLE", message: "This account role is not supported." } });
    return;
  }

  if (user.role === "client") {
    const client = user.clientId
      ? await Client.findById(user.clientId).select("isFrozen bankDetails")
      : null;
    if (!client || client.isFrozen) {
      response.status(403).json({
        error: {
          code: client ? "ACCOUNT_FROZEN" : "CLIENT_UNAVAILABLE",
          message: client ? "Your account is frozen. Please contact the administrator." : "Client account is not configured.",
        },
      });
      return;
    }
    const bankDetailsCompleted = Boolean(
      client.bankDetails?.bankName
      && client.bankDetails?.branch
      && client.bankDetails?.accountNumber
      && client.bankDetails?.ifsc,
    );
    response.locals.bankDetailsCompleted = bankDetailsCompleted;
  }

  const sessionId = new mongoose.Types.ObjectId().toString();
  const refreshToken = signRefreshToken(
    { userId: user.id, sessionId },
    config,
  );
  const accessToken = signAccessToken(
    { userId: user.id, sessionId },
    config,
  );
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  await RefreshSession.create({
    _id: sessionId,
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    expiresAt,
  });

  await AuditLog.create({
    actorUserId: user._id,
    actorRole: user.role,
    clientId: user.clientId,
    action: "auth.login",
    entityType: "User",
    entityId: user._id,
  });

  setAuthCookies(response, accessToken, refreshToken, config.isProduction);
  response.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      clientId: user.clientId?.toString() ?? null,
      onboardingCompleted: user.onboardingCompleted,
      bankDetailsCompleted: user.role === "client"
        ? Boolean(response.locals.bankDetailsCompleted)
        : true,
      mustChangePassword: user.mustChangePassword ?? false,
    },
  });
});

authRouter.post(
  "/change-password",
  authenticate(config),
  authorizeRoles("client"),
  async (request, response) => {
    const parsed = passwordChangeSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({
        error: {
          code: "INVALID_INPUT",
          message: "Enter your current password and a new password of at least 12 characters.",
        },
      });
      return;
    }

    if (parsed.data.currentPassword === parsed.data.newPassword) {
      response.status(400).json({
        error: { code: "PASSWORD_UNCHANGED", message: "Choose a new password different from your current password." },
      });
      return;
    }

    const user = await User.findById(request.user!.id).select("+passwordHash");
    if (!user || !(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
      response.status(401).json({
        error: { code: "INVALID_CREDENTIALS", message: "Your current password is incorrect." },
      });
      return;
    }

    user.passwordHash = await hashPassword(parsed.data.newPassword);
    user.mustChangePassword = false;
    await user.save();
    await RefreshSession.updateMany(
      { userId: user._id, _id: { $ne: request.user!.sessionId }, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    await AuditLog.create({
      actorUserId: user._id,
      actorRole: "client",
      clientId: user.clientId,
      action: "client.auth.password_changed",
      entityType: "User",
      entityId: user._id,
    });

    const client = user.clientId
      ? await Client.findById(user.clientId).select("bankDetails").lean()
      : null;
    const bankDetailsCompleted = Boolean(
      client?.bankDetails?.bankName
      && client.bankDetails?.branch
      && client.bankDetails?.accountNumber
      && client.bankDetails?.ifsc,
    );

    response.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        clientId: user.clientId?.toString() ?? null,
        onboardingCompleted: user.onboardingCompleted,
        bankDetailsCompleted,
        mustChangePassword: false,
      },
    });
  },
);

authRouter.post("/refresh", async (request, response) => {
  const token = request.cookies?.[REFRESH_COOKIE];
  if (typeof token !== "string") {
    clearAuthCookies(response, config.isProduction);
    response.status(401).json({ error: { code: "INVALID_SESSION", message: "Please sign in again." } });
    return;
  }

  const claims = verifySessionToken(token, config.refreshTokenSecret);
  if (!claims) {
    clearAuthCookies(response, config.isProduction);
    response.status(401).json({ error: { code: "INVALID_SESSION", message: "Please sign in again." } });
    return;
  }

  const user = await User.findById(claims.userId).select("_id role clientId isActive").lean();
  if (!user || !user.isActive) {
    await RefreshSession.updateOne({ _id: claims.sessionId }, { $set: { revokedAt: new Date() } });
    clearAuthCookies(response, config.isProduction);
    response.status(401).json({ error: { code: "INVALID_SESSION", message: "Please sign in again." } });
    return;
  }

  if (user.role === "client") {
    const client = user.clientId ? await Client.findById(user.clientId).select("isFrozen").lean() : null;
    if (!client || client.isFrozen) {
      await RefreshSession.updateOne({ _id: claims.sessionId }, { $set: { revokedAt: new Date() } });
      clearAuthCookies(response, config.isProduction);
      response.status(403).json({
        error: {
          code: client ? "ACCOUNT_FROZEN" : "CLIENT_UNAVAILABLE",
          message: client ? "Your account is frozen. Please contact the administrator." : "Client account is not configured.",
        },
      });
      return;
    }
  }

  const nextRefreshToken = signRefreshToken(
    { userId: user._id.toString(), sessionId: claims.sessionId },
    config,
  );
  const nextAccessToken = signAccessToken(
    { userId: user._id.toString(), sessionId: claims.sessionId },
    config,
  );
  const updatedSession = await RefreshSession.findOneAndUpdate(
    {
      _id: claims.sessionId,
      userId: user._id,
      tokenHash: hashToken(token),
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    {
      $set: {
        tokenHash: hashToken(nextRefreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      },
    },
    { new: true },
  ).select("_id");

  if (!updatedSession) {
    clearAuthCookies(response, config.isProduction);
    response.status(401).json({ error: { code: "INVALID_SESSION", message: "Please sign in again." } });
    return;
  }

  setAuthCookies(response, nextAccessToken, nextRefreshToken, config.isProduction);
  response.status(204).end();
});

authRouter.post("/logout", async (request, response) => {
  const token = request.cookies?.[REFRESH_COOKIE];
  const claims = typeof token === "string"
    ? verifySessionToken(token, config.refreshTokenSecret)
    : null;

  if (claims) {
    await RefreshSession.updateOne(
      { _id: claims.sessionId, userId: claims.userId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
  }

  clearAuthCookies(response, config.isProduction);
  response.status(204).end();
});

authRouter.get("/me", authenticate(config), async (request, response) => {
  const user = await User.findById(request.user!.id)
    .select("name email role clientId onboardingCompleted mustChangePassword")
    .lean();

  if (!user) {
    response.status(401).json({ error: { code: "INVALID_SESSION", message: "Please sign in again." } });
    return;
  }

  let bankDetailsCompleted = true;
  if (user.role === "client" && user.clientId) {
    const client = await Client.findById(user.clientId).select("bankDetails").lean();
    bankDetailsCompleted = Boolean(
      client?.bankDetails?.bankName
      && client.bankDetails?.branch
      && client.bankDetails?.accountNumber
      && client.bankDetails?.ifsc,
    );
  }

  response.json({
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      clientId: user.clientId?.toString() ?? null,
      onboardingCompleted: user.onboardingCompleted,
      bankDetailsCompleted,
      mustChangePassword: user.mustChangePassword ?? false,
    },
  });
});
