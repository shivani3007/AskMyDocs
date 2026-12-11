import path from "path";
import dotenv from "dotenv";
import { z } from "zod";

// Locally the .env lives in the repo root (two levels above apps/api).
// In Docker the variables come from docker-compose, so a missing file is fine.
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN_DAYS: z.coerce.number().int().min(1).max(30).default(7),

  // Browser origin allowed to call the API (the Next.js app)
  CORS_ORIGIN: z.string().default("http://localhost:3000"),

  // File storage + upload limits
  STORAGE_DIR: z.string().default("./uploads"),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_CHAT_MODEL: z.string().default("gemini-3.5-flash-lite"),
  // The key stays optional so the API can start before provider setup.
  GEMINI_API_KEY: z.string().optional(),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1); // fail fast with a clear message instead of crashing later
}

export const env = parsed.data;