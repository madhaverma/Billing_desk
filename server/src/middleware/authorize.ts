import type { RequestHandler } from "express";
import type { UserRole } from "../types/identity.js";

export function authorizeRoles(...roles: UserRole[]): RequestHandler {
  return (request, response, next) => {
    if (!request.user || !roles.includes(request.user.role)) {
      response.status(403).json({ error: { code: "FORBIDDEN", message: "You do not have permission to perform this action." } });
      return;
    }

    next();
  };
}
