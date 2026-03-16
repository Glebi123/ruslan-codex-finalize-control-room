import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(1),
  JWT_REFRESH_SECRET: z.string().min(1),
  REDIS_HOST: z.string().min(1),
  REDIS_PORT: z.coerce.number().int().positive(),
  REDIS_PASSWORD: z.string().default(""),
  MINIO_ENDPOINT: z.string().min(1).default("localhost"),
  MINIO_PORT: z.coerce.number().int().positive().default(9000),
  MINIO_USE_SSL: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .transform((value) => value === true || value === "true" || value === "1")
    .default(false),
  MINIO_BUCKET: z.string().min(1).default("eco-service"),
  MINIO_USER: z.string().min(1),
  MINIO_PASSWORD: z.string().min(1),
  WHATSAPP_API_TOKEN: z.string().min(1),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1),
  WHATSAPP_VERIFY_TOKEN: z.string().min(1),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().min(1),
  QC_WHATSAPP_NUMBER: z.string().min(1),
  APP_DOWNLOAD_URL: z.string().url().default("https://eco-service.app/download"),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_MODEL: z.string().min(1),
  OPENAI_WHISPER_MODEL: z.string().min(1),
  BINOTEL_API_KEY: z.string().min(1),
  BINOTEL_API_SECRET: z.string().min(1),
  BINOTEL_API_URL: z.url(),
  CALL_CENTER_NUMBER: z.string().min(1),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3020),
  API_PREFIX: z.string().min(1).default("api/v1"),
  CORS_ORIGINS: z.string().min(1),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(input: Record<string, unknown>): AppEnv {
  return envSchema.parse(input);
}
