import type { RequestHandler } from "express";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function requireTrustedOrigin(appOrigin: string): RequestHandler {
  const trustedOrigin = new URL(appOrigin).origin;

  return (request, response, next) => {
    if (SAFE_METHODS.has(request.method)) {
      next();
      return;
    }

    const origin = request.get("origin");
    if (origin !== trustedOrigin) {
      response.status(403).json({
        error: {
          code: "UNTRUSTED_ORIGIN",
          message: "The request origin is not allowed.",
        },
      });
      return;
    }

    next();
  };
}
