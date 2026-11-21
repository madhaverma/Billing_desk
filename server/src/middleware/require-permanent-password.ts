import type { RequestHandler } from "express";

export const requirePermanentPassword: RequestHandler = (request, response, next) => {
  if (request.user?.role === "client" && request.user.mustChangePassword) {
    response.status(403).json({
      error: {
        code: "PASSWORD_CHANGE_REQUIRED",
        message: "Set a permanent password before accessing your workspace.",
      },
    });
    return;
  }

  next();
};
