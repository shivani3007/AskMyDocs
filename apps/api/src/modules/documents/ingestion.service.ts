import { IngestionError } from "../../rag/errors";
import { parseDocument } from "../../rag/parse";
import { chunkBlocks } from "../../rag/chunk";
import { embedTexts } from "../../rag/embed";
import { storage } from "../../storage";
import {
  findForIngestion,
  markFailed,
  replaceChunksAndMarkReady,
} from "./documents.repository";

const REPLACED_MESSAGE = "Replaced by a newer version before processing finished";
const GENERIC_FAILURE_MESSAGE =
  "Processing failed unexpectedly, please try again";
const EMPTY_CHUNKS_MESSAGE = "The file contains no readable text";

function errorDetails(error: unknown): {
  errorType: string;
  errorMessage?: string;
  errorCode?: string | number;
} {
  const details: {
    errorType: string;
    errorMessage?: string;
    errorCode?: string | number;
  } = {
    errorType: typeof error,
  };

  if (error instanceof Error) {
    details.errorType = error.name;
    details.errorMessage = error.message.slice(0, 500);
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (typeof error.code === "string" || typeof error.code === "number")
  ) {
    details.errorCode = error.code;
  }

  return details;
}

function logFinalStatus(
  documentId: string,
  chunkCount: number,
  startedAt: number,
  status: string
): void {
  console.info("Document ingestion finished", {
    documentId,
    chunkCount,
    durationMs: Date.now() - startedAt,
    status,
  });
}

function logDeletedDocument(documentId: string): void {
  console.info("Document deleted during ingestion", documentId);
}

async function markFailedOrDetectDeletion(
  documentId: string,
  message: string,
  chunkCount: number,
  startedAt: number
): Promise<boolean> {
  const markedFailed = await markFailed(documentId, message);
  if (markedFailed) {
    logFinalStatus(documentId, chunkCount, startedAt, "failed");
    return false;
  }

  const currentDocument = await findForIngestion(documentId);
  if (!currentDocument) {
    logDeletedDocument(documentId);
    return true;
  }

  logFinalStatus(documentId, chunkCount, startedAt, currentDocument.status);
  return false;
}

export async function ingestDocument(documentId: string): Promise<void> {
  const startedAt = Date.now();
  let chunkCount = 0;

  try {
    const document = await findForIngestion(documentId);
    if (!document || document.status !== "processing") {
      return;
    }

    if (!document.is_active) {
      await markFailedOrDetectDeletion(
        documentId,
        REPLACED_MESSAGE,
        chunkCount,
        startedAt
      );
      return;
    }

    const buffer = await storage.read(document.storage_key);
    const parsed = await parseDocument(buffer, document.mime_type);
    const chunks = chunkBlocks(parsed.blocks);
    chunkCount = chunks.length;
    if (chunks.length === 0) {
      throw new IngestionError(EMPTY_CHUNKS_MESSAGE);
    }

    const embeddings = await embedTexts(chunks.map((chunk) => chunk.content));
    const chunksWithEmbeddings = chunks.map((chunk, index) => ({
      ...chunk,
      embedding: embeddings[index],
    }));
    const markedReady = await replaceChunksAndMarkReady(
      document.id,
      document.user_id,
      document.filename,
      chunksWithEmbeddings,
      parsed.pageCount
    );

    if (!markedReady) {
      await markFailedOrDetectDeletion(
        documentId,
        REPLACED_MESSAGE,
        chunkCount,
        startedAt
      );
      return;
    }

    logFinalStatus(
      documentId,
      chunkCount,
      startedAt,
      "ready"
    );
  } catch (error) {
    const message =
      error instanceof IngestionError ? error.message : GENERIC_FAILURE_MESSAGE;
    try {
      const deleted = await markFailedOrDetectDeletion(
        documentId,
        message,
        chunkCount,
        startedAt
      );
      if (!deleted && !(error instanceof IngestionError)) {
        console.error("Document ingestion failed", {
          documentId,
          ...errorDetails(error),
        });
      }
    } catch (markError) {
      try {
        const currentDocument = await findForIngestion(documentId);
        if (!currentDocument) {
          logDeletedDocument(documentId);
          return;
        }
      } catch {
        // The following status-update log is the only useful signal if the
        // database cannot confirm whether deletion completed.
      }

      if (!(error instanceof IngestionError)) {
        console.error("Document ingestion failed", {
          documentId,
          ...errorDetails(error),
        });
      }
      console.error("Could not update ingestion status", {
        documentId,
        ...errorDetails(markError),
      });
      logFinalStatus(documentId, chunkCount, startedAt, "status_update_failed");
    }
  }
}
