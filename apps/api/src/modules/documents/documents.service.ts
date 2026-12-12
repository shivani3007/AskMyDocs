import { createHash, randomUUID } from "crypto";
import path from "path";
import { BlobNotFoundError } from "@vercel/blob";
import { env } from "../../config/env";
import { sanitizeFilename } from "./documents.schema";
import { validateUpload } from "./documents.validation";
import {
  countActiveForUser,
  DocumentRow,
  DocumentFileRow,
  deleteAllVersions,
  findDocumentFile,
  findByStorageKeyForUser,
  findByIdForUser,
  findActiveByFilename,
  listActiveForUser,
  resetFailedToProcessing,
  createVersion,
} from "./documents.repository";
import { isVercelBlobEnabled, storage } from "../../storage";
import { enqueueIngestion } from "./ingestion.queue";
import { AppError } from "../../utils/AppError";
import {
  ALLOWED_UPLOAD_TYPES,
  HTTP_STATUS,
  ORIGINAL_FILE_CONTENT_TYPES,
  ORIGINAL_FILE_LOG_ERROR_CODE_MAX_LENGTH,
  STORAGE_REMOVE_MAX_ATTEMPTS,
  STORAGE_REMOVE_RETRY_DELAY_MS,
  VIEWABLE_INLINE_TYPES,
} from "../../config/constants";
import type { ListQuery } from "./documents.schema";

type UploadFile = Pick<Express.Multer.File, "originalname" | "buffer">;
type AllowedExtension = keyof typeof ALLOWED_UPLOAD_TYPES;

const MAX_UPLOAD_BYTES = env.MAX_UPLOAD_MB * 1024 * 1024;
const UUID_FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isAllowedExtension(extension: string): extension is AllowedExtension {
  return Object.hasOwn(ALLOWED_UPLOAD_TYPES, extension);
}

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

function getUploadMetadata(
  filename: string,
  sizeBytes: number,
  encoding: "latin1" | "utf8" = "latin1"
): {
  safeName: string;
  ext: AllowedExtension;
  mimeType: string;
} {
  const safeName = sanitizeFilename(filename, encoding);
  const ext = path.extname(safeName).toLowerCase();
  if (!isAllowedExtension(ext)) {
    throw new AppError(
      HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      "Unsupported file type. Allowed: PDF, DOCX, TXT, MD"
    );
  }
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "File is empty");
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) {
    throw new AppError(
      HTTP_STATUS.PAYLOAD_TOO_LARGE,
      `File too large (max ${env.MAX_UPLOAD_MB} MB)`
    );
  }

  return {
    safeName,
    ext,
    mimeType: ALLOWED_UPLOAD_TYPES[ext],
  };
}

export function isOwnedBlobStorageKey(
  userId: string,
  storageKey: string
): boolean {
  const [ownerId, storedFilename, ...extraSegments] = storageKey.split("/");
  if (
    ownerId !== userId ||
    !storedFilename ||
    extraSegments.length > 0
  ) {
    return false;
  }

  const ext = path.extname(storedFilename).toLowerCase();
  const id = storedFilename.slice(0, -ext.length);
  return (
    UUID_FILENAME_PATTERN.test(id) &&
    isAllowedExtension(ext)
  );
}

export function createDocumentUploadSession(
  userId: string,
  filename: string,
  sizeBytes: number
):
  | { provider: "disk" }
  | { provider: "vercel-blob"; storageKey: string; contentType: string } {
  const { ext, mimeType } = getUploadMetadata(filename, sizeBytes, "utf8");
  if (!isVercelBlobEnabled) {
    return { provider: "disk" };
  }

  return {
    provider: "vercel-blob",
    storageKey: `${userId}/${randomUUID()}${ext}`,
    contentType: mimeType,
  };
}

export function getBlobUploadContentType(
  userId: string,
  storageKey: string
): string {
  if (!isOwnedBlobStorageKey(userId, storageKey)) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Upload not found");
  }
  const ext = path.extname(storageKey).toLowerCase();
  if (!isAllowedExtension(ext)) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Upload not found");
  }
  return ALLOWED_UPLOAD_TYPES[ext];
}

async function removeAfterUploadFailure(storageKey: string): Promise<void> {
  try {
    await storage.remove(storageKey);
  } catch (error) {
    const errorType =
      typeof error === "object" &&
      error !== null &&
      "constructor" in error &&
      typeof error.constructor === "function"
        ? error.constructor.name
        : typeof error;
    console.error("Failed to clean up an incomplete document upload", {
      errorType,
    });
  }
}

export async function uploadDocument(
  userId: string,
  file: UploadFile
): Promise<{ document: PublicDocument; duplicate: boolean }> {
  return saveUploadedDocument(userId, file);
}

export async function uploadDocumentFromStorage(
  userId: string,
  storageKey: string,
  filename: string
): Promise<{ document: PublicDocument; duplicate: boolean }> {
  if (!isVercelBlobEnabled || !isOwnedBlobStorageKey(userId, storageKey)) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Upload not found");
  }

  const existingUpload = await findByStorageKeyForUser(userId, storageKey);
  if (existingUpload) {
    return { document: toPublicDocument(existingUpload), duplicate: true };
  }

  let buffer: Buffer;
  try {
    buffer = await storage.read(storageKey);
  } catch (error) {
    if (error instanceof BlobNotFoundError) {
      throw new AppError(HTTP_STATUS.NOT_FOUND, "Uploaded file not found");
    }
    throw error;
  }

  try {
    const safeName = sanitizeFilename(filename, "utf8");
    if (
      path.extname(safeName).toLowerCase() !==
      path.extname(storageKey).toLowerCase()
    ) {
      throw new AppError(
        HTTP_STATUS.BAD_REQUEST,
        "File name does not match upload"
      );
    }

    return await saveUploadedDocument(
      userId,
      { originalname: safeName, buffer },
      storageKey,
      "utf8"
    );
  } catch (error) {
    await removeAfterUploadFailure(storageKey);
    throw error;
  }
}

async function saveUploadedDocument(
  userId: string,
  file: UploadFile,
  existingStorageKey?: string,
  filenameEncoding: "latin1" | "utf8" = "latin1"
): Promise<{ document: PublicDocument; duplicate: boolean }> {
  const { safeName } = getUploadMetadata(
    file.originalname,
    file.buffer.length,
    filenameEncoding
  );
  const { mimeType, ext } = validateUpload(file, safeName);
  const contentHash = createHash("sha256").update(file.buffer).digest("hex");
  const existing = await findActiveByFilename(userId, safeName);

  if (
    existing &&
    existing.content_hash === contentHash &&
    (existing.status === "processing" || existing.status === "ready")
  ) {
    if (existingStorageKey && existing.storage_key !== existingStorageKey) {
      await storage.remove(existingStorageKey);
    }
    return { document: toPublicDocument(existing), duplicate: true };
  }

  const id = randomUUID();
  const storageKey = existingStorageKey ?? `${userId}/${id}${ext}`;

  if (!existingStorageKey) {
    await storage.save(storageKey, file.buffer);
  }
  let row: DocumentRow;
  try {
    row = await createVersion({
      id,
      userId,
      filename: safeName,
      mimeType,
      sizeBytes: file.buffer.length,
      storageKey,
      contentHash,
    });
  } catch (error) {
    await removeAfterUploadFailure(storageKey);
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

export interface OriginalFileDependencies {
  findDocumentFile: typeof findDocumentFile;
  readFile: (storageKey: string) => Promise<Buffer>;
}

const originalFileDependencies: OriginalFileDependencies = {
  findDocumentFile,
  readFile: (storageKey) => storage.read(storageKey),
};

function getStorageErrorCode(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Za-z0-9_-]+$/.test(error.code)
  ) {
    return error.code.slice(0, ORIGINAL_FILE_LOG_ERROR_CODE_MAX_LENGTH);
  }
  return "UNKNOWN";
}

export async function getOriginalFile(
  userId: string,
  id: string,
  download: boolean,
  dependencies: OriginalFileDependencies = originalFileDependencies
): Promise<{
  buffer: Buffer;
  contentType: string;
  filename: string;
  inline: boolean;
}> {
  const document = await dependencies.findDocumentFile(id, userId);
  if (!document) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Document not found");
  }

  let buffer: Buffer;
  try {
    buffer = await dependencies.readFile(document.storage_key);
  } catch (error) {
    console.error(`Original file read failed (${getStorageErrorCode(error)})`);
    throw new AppError(
      HTTP_STATUS.NOT_FOUND,
      "The original file is no longer available"
    );
  }

  const knownContentType = Object.hasOwn(
    ORIGINAL_FILE_CONTENT_TYPES,
    document.mime_type
  )
    ? ORIGINAL_FILE_CONTENT_TYPES[
        document.mime_type as keyof typeof ORIGINAL_FILE_CONTENT_TYPES
      ]
    : undefined;
  const contentType = knownContentType ?? "application/octet-stream";
  const inline =
    knownContentType !== undefined &&
    !download &&
    (VIEWABLE_INLINE_TYPES as readonly string[]).includes(document.mime_type);

  return { buffer, contentType, filename: document.filename, inline };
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
