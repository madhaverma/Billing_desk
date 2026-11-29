import type { Request, Response } from "express";
import mongoose from "mongoose";
import { app } from "../server/src/app.js";
import { config } from "../server/src/config.js";

let connectionPromise: Promise<typeof mongoose> | undefined;

async function connectToDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) return;

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(config.mongoUri).catch((error: unknown) => {
      connectionPromise = undefined;
      throw error;
    });
  }

  await connectionPromise;
}

export default async function handler(request: Request, response: Response): Promise<void> {
  try {
    await connectToDatabase();
  } catch (error) {
    console.error("Unable to connect to MongoDB for API request", error);
    response.status(503).json({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "The service is temporarily unavailable.",
      },
    });
    return;
  }

  app(request, response);
}
