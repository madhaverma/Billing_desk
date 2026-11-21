import type { RequestHandler } from "express";

export const requireClient: RequestHandler = (request, response, next) => {
  if (request.user?.role !== "client" || !request.user.clientId) {
    response.status(403).json({
      error: { code: "CLIENT_REQUIRED", message: "An active Client account is required." },
    });
    return;
  }

  next();
};
