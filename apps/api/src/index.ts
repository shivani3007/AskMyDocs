import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import { HTTP_STATUS } from "./config/constants";
import { checkDb, closeDb } from "./db/pool";
import { errorHandler, notFound } from "./middleware/error";
import { authRouter } from "./modules/auth/auth.routes";
 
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
    res.status(HTTP_STATUS.SERVICE_UNAVAILABLE).json({
      status: "error",
      message: "database unavailable",
    });
  }
});
 
app.use("/auth", authRouter);
// app.use("/documents", documentsRouter);
// app.use("/chat", chatRouter);
 
app.use(notFound);
app.use(errorHandler);
 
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
