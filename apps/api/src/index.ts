import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import {
  HTTP_STATUS,
  INGESTION_SHUTDOWN_TIMEOUT_MS,
} from "./config/constants";
import { checkDb, closeDb } from "./db/pool";
import { errorHandler, notFound } from "./middleware/error";
import { authRouter } from "./modules/auth/auth.routes";
import { chatRouter } from "./modules/chat/chat.routes";
import { documentsRouter } from "./modules/documents/documents.routes";
import { listProcessingDocumentIds } from "./modules/documents/documents.repository";
import {
  enqueueIngestion,
  waitForIngestionQueueIdle,
} from "./modules/documents/ingestion.queue";
 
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
 
app.use((req, res, next) => {
  console.log("INCOMING:", req.method, req.originalUrl, req.url);
  next();
});
app.use("/api/auth", authRouter);
app.use("/api/documents", documentsRouter);
app.use("/api/chat", chatRouter);
 
app.use(notFound);
app.use(errorHandler);
 
// ---------- Start + graceful shutdown ----------
async function main() {
  await checkDb(); // fail at startup if the DB or pgvector is not ready
  const processingDocumentIds = await listProcessingDocumentIds();
  for (const documentId of processingDocumentIds) {
    enqueueIngestion(documentId);
  }
 
  const server = app.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}`);
  });
 
  const shutdown = async (signal: string) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      await waitForIngestionQueueIdle(INGESTION_SHUTDOWN_TIMEOUT_MS);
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
