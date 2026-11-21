import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorize.js";
import { AuditLog } from "../models/AuditLog.js";
import { Client } from "../models/Client.js";
import { RefreshSession } from "../models/RefreshSession.js";
import { User } from "../models/User.js";
import { hashPassword } from "../security/password.js";

const clientIdSchema = z.string().regex(/^[a-f\d]{24}$/i);
const temporaryPasswordSchema = z.string().min(12).max(72).refine(
  (password) => Buffer.byteLength(password, "utf8") <= 72,
  "password exceeds bcrypt's 72-byte limit",
);
const createClientSchema = z.object({
  companyName: z.string().trim().min(1).max(160),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  username: z.string().trim().min(3).max(64).optional(),
  phone: z.string().trim().max(32).default(""),
  temporaryPassword: temporaryPasswordSchema.optional(),
}).strict();
const editClientSchema = z.object({
  companyName: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().max(254).optional(),
  username: z.string().trim().min(3).max(64).nullable().optional(),
  phone: z.string().trim().max(32).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "at least one field is required");
const freezeBodySchema = z.object({
  reason: z.string().trim().max(500).default(""),
}).strict();
const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().max(120).optional(),
  status: z.enum(["all", "active", "frozen"]).default("all"),
  onboarding: z.enum(["all", "complete", "incomplete"]).default("all"),
});

export const adminRouter = Router();
adminRouter.use(authenticate(config), authorizeRoles("admin"));

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === 11000;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function generateTemporaryPassword(): string {
  return randomBytes(18).toString("base64url");
}

async function removePartialClient(userId?: mongoose.Types.ObjectId, clientId?: mongoose.Types.ObjectId): Promise<void> {
  const cleanup = await Promise.allSettled([
    ...(clientId ? [Client.deleteOne({ _id: clientId })] : []),
    ...(userId ? [User.deleteOne({ _id: userId })] : []),
  ]);
  for (const result of cleanup) {
    if (result.status === "rejected") {
      console.error("Unable to roll back partially created Client account", result.reason);
    }
  }
}

adminRouter.get("/overview", async (_request, response) => {
  const [totalClients, frozenClients, incompleteProfiles, recentlyCreated] = await Promise.all([
    Client.countDocuments(),
    Client.countDocuments({ isFrozen: true }),
    User.countDocuments({ role: "client", onboardingCompleted: false }),
    Client.find().sort({ createdAt: -1 }).limit(5).lean(),
  ]);
  const recentUsers = await User.find({ _id: { $in: recentlyCreated.map((client) => client.userId) } })
    .select("name email")
    .lean();
  const recentUsersById = new Map(recentUsers.map((user) => [user._id.toString(), user]));

  response.json({
    totalClients,
    activeClients: totalClients - frozenClients,
    frozenClients,
    incompleteProfiles,
    recentlyCreated: recentlyCreated.map((client) => {
      const user = recentUsersById.get(client.userId.toString());
      return {
        id: client._id.toString(),
        companyName: client.tradeName || client.legalName,
        createdAt: client.createdAt,
        account: user ? { name: user.name, email: user.email } : null,
      };
    }),
  });
});

adminRouter.get("/clients", async (request, response) => {
  const parsedQuery = listQuerySchema.safeParse(request.query);
  if (!parsedQuery.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Client list filters are invalid." } });
    return;
  }

  const { page, limit, q, status, onboarding } = parsedQuery.data;
  const clientFilters: Record<string, unknown>[] = [];
  if (status === "active") clientFilters.push({ isFrozen: false });
  if (status === "frozen") clientFilters.push({ isFrozen: true });

  const userFilter: Record<string, unknown> = { role: "client" };
  if (onboarding === "complete") userFilter.onboardingCompleted = true;
  if (onboarding === "incomplete") userFilter.onboardingCompleted = false;

  if (q) {
    const search = new RegExp(escapeRegex(q), "i");
    userFilter.$or = [{ name: search }, { email: search }, { username: search }];
    const matchingUsers = await User.find(userFilter).distinct("_id");
    clientFilters.push({
      $or: [
        { legalName: search },
        { tradeName: search },
        { "contacts.phone": search },
        { userId: { $in: matchingUsers } },
      ],
    });
  } else if (onboarding !== "all") {
    const matchingUsers = await User.find(userFilter).distinct("_id");
    clientFilters.push({ userId: { $in: matchingUsers } });
  }

  const filter = clientFilters.length ? { $and: clientFilters } : {};
  const [clients, total] = await Promise.all([
    Client.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Client.countDocuments(filter),
  ]);
  const users = await User.find({ _id: { $in: clients.map((client) => client.userId) } })
    .select("name email username isActive onboardingCompleted createdAt")
    .lean();
  const usersById = new Map(users.map((user) => [user._id.toString(), user]));

  response.json({
    clients: clients.map((client) => {
      const user = usersById.get(client.userId.toString());
      return {
        id: client._id.toString(),
        legalName: client.legalName,
        tradeName: client.tradeName,
        isFrozen: client.isFrozen,
        frozenAt: client.frozenAt,
        frozenReason: client.frozenReason,
        createdAt: client.createdAt,
        account: user
          ? {
              id: user._id.toString(),
              name: user.name,
              email: user.email,
              username: user.username,
              isActive: user.isActive,
              onboardingCompleted: user.onboardingCompleted,
              createdAt: user.createdAt,
            }
          : null,
      };
    }),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

adminRouter.get("/clients/:clientId", async (request, response) => {
  const parsedId = clientIdSchema.safeParse(request.params.clientId);
  if (!parsedId.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Client ID is invalid." } });
    return;
  }

  const client = await Client.findById(parsedId.data).lean();
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Client account was not found." } });
    return;
  }
  const user = await User.findById(client.userId)
    .select("name email username isActive onboardingCompleted createdAt")
    .lean();

  response.json({
    client: {
      id: client._id.toString(),
      legalName: client.legalName,
      tradeName: client.tradeName,
      isFrozen: client.isFrozen,
      frozenAt: client.frozenAt,
      frozenReason: client.frozenReason,
      contacts: client.contacts,
      createdAt: client.createdAt,
      account: user,
    },
  });
});

adminRouter.post("/clients", async (request, response) => {
  const parsed = createClientSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Client account details are invalid." } });
    return;
  }

  const input = parsed.data;
  const temporaryPassword = input.temporaryPassword ?? generateTemporaryPassword();
  let user: InstanceType<typeof User> | undefined;
  let client: InstanceType<typeof Client> | undefined;

  try {
    user = await User.create({
      name: input.name,
      email: input.email.toLowerCase(),
      username: input.username?.toLowerCase(),
      passwordHash: await hashPassword(temporaryPassword),
      role: "client",
      isActive: true,
      onboardingCompleted: false,
      mustChangePassword: true,
    });
    client = await Client.create({
      userId: user._id,
      tradeName: input.companyName,
      companyEmail: input.email.toLowerCase(),
      contacts: [{
        name: input.name,
        phone: input.phone,
        email: input.email.toLowerCase(),
        contactType: "primary",
        isDefault: true,
      }],
    });
    user.clientId = client._id;
    await user.save();
    await AuditLog.create({
      actorUserId: request.user!.id,
      actorRole: "admin",
      clientId: client.id,
      action: "admin.client.created",
      entityType: "Client",
      entityId: client._id,
      details: { email: user.email },
    });
  } catch (error) {
    await removePartialClient(user?._id, client?._id);
    if (isDuplicateKeyError(error)) {
      response.status(409).json({ error: { code: "ACCOUNT_EXISTS", message: "An account with that email or username already exists." } });
      return;
    }
    throw error;
  }

  response.status(201).json({
    client: {
      id: client!.id,
      companyName: client!.tradeName,
      account: { id: user!.id, name: user!.name, email: user!.email, username: user!.username },
    },
    ...(input.temporaryPassword ? {} : { temporaryPassword }),
  });
});

adminRouter.patch("/clients/:clientId", async (request, response) => {
  const parsedId = clientIdSchema.safeParse(request.params.clientId);
  const parsedBody = editClientSchema.safeParse(request.body);
  if (!parsedId.success || !parsedBody.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Client details are invalid." } });
    return;
  }

  const client = await Client.findById(parsedId.data);
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Client account was not found." } });
    return;
  }
  const user = await User.findById(client.userId);
  if (!user) {
    response.status(409).json({ error: { code: "ACCOUNT_INCONSISTENT", message: "The Client login account is unavailable." } });
    return;
  }

  const changes = parsedBody.data;
  if (changes.name !== undefined) {
    user.name = changes.name;
    const primaryContact = client.contacts.find((contact) => contact.isDefault) ?? client.contacts[0];
    if (primaryContact) primaryContact.name = changes.name;
  }
  if (changes.email !== undefined) {
    user.email = changes.email.toLowerCase();
    client.companyEmail = changes.email.toLowerCase();
    const primaryContact = client.contacts.find((contact) => contact.isDefault) ?? client.contacts[0];
    if (primaryContact) primaryContact.email = changes.email.toLowerCase();
  }
  if (changes.username !== undefined) user.username = changes.username?.toLowerCase();
  if (changes.companyName !== undefined) client.tradeName = changes.companyName;
  if (changes.phone !== undefined) {
    const primaryContact = client.contacts.find((contact) => contact.isDefault) ?? client.contacts[0];
    if (primaryContact) primaryContact.phone = changes.phone;
  }

  try {
    await user.save();
    await client.save();
    await AuditLog.create({
      actorUserId: request.user!.id,
      actorRole: "admin",
      clientId: client.id,
      action: "admin.client.updated",
      entityType: "Client",
      entityId: client._id,
      details: { fields: Object.keys(changes) },
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      response.status(409).json({ error: { code: "ACCOUNT_EXISTS", message: "An account with that email or username already exists." } });
      return;
    }
    throw error;
  }

  response.json({
    client: { id: client.id, companyName: client.tradeName },
    account: { id: user.id, name: user.name, email: user.email, username: user.username },
  });
});

adminRouter.post("/clients/:clientId/reset-password", async (request, response) => {
  const parsedId = clientIdSchema.safeParse(request.params.clientId);
  const bodySchema = z.object({ temporaryPassword: temporaryPasswordSchema.optional() }).strict();
  const parsedBody = bodySchema.safeParse(request.body ?? {});
  if (!parsedId.success || !parsedBody.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Password reset request is invalid." } });
    return;
  }

  const client = await Client.findById(parsedId.data);
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Client account was not found." } });
    return;
  }
  const user = await User.findById(client.userId);
  if (!user) {
    response.status(409).json({ error: { code: "ACCOUNT_INCONSISTENT", message: "The Client login account is unavailable." } });
    return;
  }

  const temporaryPassword = parsedBody.data.temporaryPassword ?? generateTemporaryPassword();
  user.passwordHash = await hashPassword(temporaryPassword);
  user.mustChangePassword = true;
  await user.save();
  await RefreshSession.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
  await AuditLog.create({
    actorUserId: request.user!.id,
    actorRole: "admin",
    clientId: client.id,
    action: "admin.client.password_reset",
    entityType: "User",
    entityId: user._id,
  });

  response.json({
    message: "Client credentials were reset.",
    ...(parsedBody.data.temporaryPassword ? {} : { temporaryPassword }),
  });
});

adminRouter.post("/clients/:clientId/freeze", async (request, response) => {
  const parsedId = clientIdSchema.safeParse(request.params.clientId);
  const parsedBody = freezeBodySchema.safeParse(request.body ?? {});
  if (!parsedId.success || !parsedBody.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Client ID or freeze reason is invalid." } });
    return;
  }

  const client = await Client.findById(parsedId.data);
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Client account was not found." } });
    return;
  }

  if (!client.isFrozen) {
    client.isFrozen = true;
    client.frozenAt = new Date();
    client.frozenReason = parsedBody.data.reason;
    client.frozenBy = new mongoose.Types.ObjectId(request.user!.id);
    await client.save();
    await AuditLog.create({
      actorUserId: request.user!.id,
      actorRole: "admin",
      clientId: client.id,
      action: "admin.client.frozen",
      entityType: "Client",
      entityId: client._id,
      details: { reason: parsedBody.data.reason },
    });
  }

  response.json({ id: client.id, isFrozen: client.isFrozen, frozenAt: client.frozenAt });
});

adminRouter.post("/clients/:clientId/unfreeze", async (request, response) => {
  const parsedId = clientIdSchema.safeParse(request.params.clientId);
  if (!parsedId.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Client ID is invalid." } });
    return;
  }

  const client = await Client.findById(parsedId.data);
  if (!client) {
    response.status(404).json({ error: { code: "CLIENT_NOT_FOUND", message: "Client account was not found." } });
    return;
  }

  if (client.isFrozen) {
    client.isFrozen = false;
    client.frozenAt = null;
    client.frozenReason = "";
    client.frozenBy = null;
    await client.save();
    await AuditLog.create({
      actorUserId: request.user!.id,
      actorRole: "admin",
      clientId: client.id,
      action: "admin.client.unfrozen",
      entityType: "Client",
      entityId: client._id,
    });
  }

  response.json({ id: client.id, isFrozen: client.isFrozen });
});
