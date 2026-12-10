import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import { checkDb, closeDb } from "./db/pool";
 
const app = express();
 
// ---------- Global middleware ----------
app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN, // only the web app may call the API
    credentials: true,       // needed for httpOnly auth cookies
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
 
// ---------- Routes ----------
app.get("/health", async (_req, res) => {
  try {
    await checkDb();
    res.json({ status: "ok" });
  } catch (err) {
    console.error("Health check failed:", err);
    res.status(503).json({ status: "error", message: "database unavailable" });
  }
});
 
// Mount feature routers here as you build them:
// app.use("/auth", authRouter);
// app.use("/documents", documentsRouter);
// app.use("/chat", chatRouter);
 
// ---------- 404 + error handling (move to middleware/error.ts later) ----------
app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});
 
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  // Never leak stack traces or internals to the client.
  res.status(500).json({ error: "Internal server error" });
});
 
// ---------- Start + graceful shutdown ----------
async function main() {
  await checkDb(); // fail at startup if the DB or pgvector is not ready
 
  const server = app.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}`);
  });
 
  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}
 
main().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
