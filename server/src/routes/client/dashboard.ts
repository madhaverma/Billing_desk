import { Router } from "express";
import { getClientDashboard } from "../../services/client-dashboard.js";

export const dashboardRouter = Router();

dashboardRouter.get("/", async (request, response) => {
  const dashboard = await getClientDashboard(request.user!.clientId!);
  response.json(dashboard);
});
