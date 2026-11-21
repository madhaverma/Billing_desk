import { Router } from "express";
import { config } from "../../config.js";
import { authenticate } from "../../middleware/authenticate.js";
import { authorizeRoles } from "../../middleware/authorize.js";
import { requireClient } from "../../middleware/require-client.js";
import { requirePermanentPassword } from "../../middleware/require-permanent-password.js";
import { buyersRouter } from "./buyers.js";
import { billsRouter } from "./bills.js";
import { dashboardRouter } from "./dashboard.js";
import { profileRouter } from "./profile.js";

export const clientRouter = Router();

clientRouter.use(authenticate(config), authorizeRoles("client"), requirePermanentPassword, requireClient);
clientRouter.use("/profile", profileRouter);
clientRouter.use("/buyers", buyersRouter);
clientRouter.use("/bills", billsRouter);
clientRouter.use("/dashboard", dashboardRouter);
