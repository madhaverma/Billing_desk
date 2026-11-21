import mongoose from "mongoose";
import { app } from "./app.js";
import { config } from "./config.js";

async function startServer(): Promise<void> {
  await mongoose.connect(config.mongoUri);
  app.listen(config.port, () => {
    console.info(`Client Billing API listening on port ${config.port}`);
  });
}

startServer().catch((error: unknown) => {
  console.error("Unable to start Client Billing API", error);
  process.exitCode = 1;
});
