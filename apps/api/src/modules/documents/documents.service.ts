import { createHash, randomUUID } from "crypto";
import { sanitizeFilename } from "./documents.schema";
import { validateUpload } from "./documents.validation";
import {
  countActiveForUser,
  DocumentRow,
  deleteAllVersions,
  findByIdForUser,
  findActiveByFilename,
  listActiveForUser,
  resetFailedToProcessing,
  createVersion,
} from "./documents.repository";
import { storage } from "../../storage";
import { enqueueIngestion } from "./ingestion.queue";
import { AppError } from "../../utils/AppError";
import {
  HTTP_STATUS,
  STORAGE_REMOVE_MAX_ATTEMPTS,
  STORAGE_REMOVE_RETRY_DELAY_MS,
} from "../../config/constants";
import type { ListQuery } from "./documents.schema";

interface DeleteDocumentDependencies {
  deleteVersions: typeof deleteAllVersions;
  removeFile: (key: string) => Promise<void>;
  wait: (milliseconds: number) => Promise<void>;
}

const deleteDocumentDependencies: DeleteDocumentDependencies = {
  deleteVersions: deleteAllVersions,
  removeFile: (key) => storage.remove(key),
  wait: (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
};

export interface PublicDocument {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
  isActive: boolean;
  status: DocumentRow["status"];
  errorMessage: string | null;
  pageCount: number | null;
  chunkCount: number;
  createdAt: Date;
}

export function toPublicDocument(row: DocumentRow): PublicDocument {
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    version: row.version,
    isActive: row.is_active ?? true,
    status: row.status,
    errorMessage:
      row.status === "failed" ? row.error_message ?? null : null,
    pageCount:
      row.mime_type === "text/plain" || row.mime_type === "text/markdown"
        ? null
        : row.page_count ?? null,
    chunkCount: Number(row.chunk_count ?? 0),
    createdAt: row.created_at,
  };
}

export async function uploadDocument(
  userId: string,
  file: Express.Multer.File
): Promise<{ document: PublicDocument; duplicate: boolean }> {
  const safeName = sanitizeFilename(file.originalname);
  const { mimeType, ext } = validateUpload(file, safeName);
  const contentHash = createHash("sha256").update(file.buffer).digest("hex");
  const existing = await findActiveByFilename(userId, safeName);

  if (
    existing &&
    existing.content_hash === contentHash &&
    (existing.status === "processing" || existing.status === "ready")
  ) {
    return { document: toPublicDocument(existing), duplicate: true };
  }

  const id = randomUUID();
  const storageKey = `${userId}/${id}${ext}`;

  await storage.save(storageKey, file.buffer);
  let row: DocumentRow;
  try {
    row = await createVersion({
      id,
      userId,
      filename: safeName,
      mimeType,
      sizeBytes: file.size,
      storageKey,
      contentHash,
    });
  } catch (error) {
    try {
      await storage.remove(storageKey);
    } catch {
      // Preserve the database error if cleanup also fails.
    }
    throw error;
  }

  enqueueIngestion(row.id);
  return { document: toPublicDocument(row), duplicate: false };
}

export async function listDocuments(
  userId: string,
  limit: ListQuery["limit"],
  offset: ListQuery["offset"]
): Promise<{ documents: PublicDocument[]; total: number }> {
  const [rows, total] = await Promise.all([
    listActiveForUser(userId, limit, offset),
    countActiveForUser(userId),
  ]);
  return { documents: rows.map(toPublicDocument), total };
}

export async function getDocument(
  userId: string,
  id: string
): Promise<PublicDocument> {
  const document = await findByIdForUser(id, userId);
  if (!document) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Document not found");
  }
  return toPublicDocument(document);
}

export async function retryDocument(
  userId: string,
  id: string
): Promise<PublicDocument> {
  const document = await findByIdForUser(id, userId);
  if (!document) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Document not found");
  }
  if (document.status !== "failed") {
    throw new AppError(
      HTTP_STATUS.CONFLICT,
      "Only failed documents can be retried"
    );
  }
  if (!document.is_active) {
    throw new AppError(
      HTTP_STATUS.CONFLICT,
      "Only the latest version of a document can be retried"
    );
  }

  const reset = await resetFailedToProcessing(id, userId);
  if (!reset) {
    throw new AppError(
      HTTP_STATUS.CONFLICT,
      "Document is already being processed"
    );
  }

  const updatedDocument = await findByIdForUser(id, userId);
  if (!updatedDocument) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Document not found");
  }

  enqueueIngestion(id);
  return toPublicDocument(updatedDocument);
}

export async function deleteDocument(
  userId: string,
  id: string,
  dependencies: DeleteDocumentDependencies = deleteDocumentDependencies
): Promise<number> {
  const deleted = await dependencies.deleteVersions(id, userId);
  if (!deleted) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Document not found");
  }

  const failedStorageKeys: string[] = [];
  for (const storageKey of deleted.storageKeys) {
    let removed = false;
    for (
      let attempt = 1;
      attempt <= STORAGE_REMOVE_MAX_ATTEMPTS;
      attempt += 1
    ) {
      try {
        await dependencies.removeFile(storageKey);
        removed = true;
        break;
      } catch {
        if (attempt < STORAGE_REMOVE_MAX_ATTEMPTS) {
          await dependencies.wait(STORAGE_REMOVE_RETRY_DELAY_MS);
        }
      }
    }

    if (!removed) {
      failedStorageKeys.push(storageKey);
    }
  }

  if (failedStorageKeys.length > 0) {
    console.error(
      JSON.stringify({
        count: failedStorageKeys.length,
        storageKeys: failedStorageKeys,
      })
    );
  }

  if (deleted.deletedConversationCount > 0) {
    console.info("Deleted conversations", deleted.deletedConversationCount);
  }
  return deleted.deletedConversationCount;
}
