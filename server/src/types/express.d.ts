import type { UserRole } from "../types/identity.js";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: UserRole;
        clientId: string | null;
        sessionId: string;
        mustChangePassword: boolean;
      };
    }
  }
}

export {};
