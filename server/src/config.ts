import "dotenv/config";
import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  APP_ORIGIN: z.string().url().refine(
    (value) => new URL(value).origin === value,
    "must be an origin without a path",
  ),
  ACCESS_TOKEN_SECRET: z.string().min(32),
  REFRESH_TOKEN_SECRET: z.string().min(32),
}).superRefine((environment, context) => {
  if (environment.ACCESS_TOKEN_SECRET === environment.REFRESH_TOKEN_SECRET) {
    context.addIssue({
      code: "custom",
      path: ["REFRESH_TOKEN_SECRET"],
      message: "must differ from ACCESS_TOKEN_SECRET",
    });
  }
});

const parsedConfig = configSchema.safeParse(process.env);

if (!parsedConfig.success) {
  throw new Error(`Invalid server configuration: ${parsedConfig.error.message}`);
}

export const config = {
  environment: parsedConfig.data.NODE_ENV,
  port: parsedConfig.data.PORT,
  mongoUri: parsedConfig.data.MONGODB_URI,
  appOrigin: parsedConfig.data.APP_ORIGIN,
  accessTokenSecret: parsedConfig.data.ACCESS_TOKEN_SECRET,
  refreshTokenSecret: parsedConfig.data.REFRESH_TOKEN_SECRET,
  isProduction: parsedConfig.data.NODE_ENV === "production",
};
