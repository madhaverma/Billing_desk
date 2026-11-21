import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { authenticate } from "../middleware/authenticate.js";
import { requirePermanentPassword } from "../middleware/require-permanent-password.js";
import { AuditLog } from "../models/AuditLog.js";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  action: z.string().trim().max(100).optional(),
  clientId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

export const auditRouter = Router();
auditRouter.use(authenticate(config), requirePermanentPassword);

auditRouter.get("/", async (request, response) => {
  const parsed = querySchema.safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: { code: "INVALID_INPUT", message: "Audit log filters are invalid." } });
    return;
  }

  const { page, limit, action } = parsed.data;
  const filter: Record<string, unknown> = {};
  if (request.user!.role === "client") {
    filter.clientId = request.user!.clientId;
  } else if (parsed.data.clientId) {
    filter.clientId = parsed.data.clientId;
  }
  if (action) filter.action = action;

  const [entries, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ timestamp: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select("actorUserId actorRole clientId action entityType entityId details timestamp")
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  response.json({ entries, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});
