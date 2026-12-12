import { query, withTransaction } from "../../db/pool";
import {
  CHUNK_INSERT_BATCH_SIZE,
  ERROR_MESSAGE_MAX_LENGTH,
} from "../../config/constants";

export type DocumentStatus = "processing" | "ready" | "failed";

export interface DocumentRow {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number | string;
  content_hash?: string;
  version: number;
  status: DocumentStatus;
  created_at: Date;
  is_active?: boolean;
  error_message?: string | null;
  page_count?: number | null;
  chunk_count?: number | string;
}

export interface DocumentListRow extends DocumentRow {
  is_active: boolean;
  error_message: string | null;
  page_count: number | null;
  chunk_count: number | string;
}

export interface DocumentFileRow {
  filename: string;
  mime_type: string;
  storage_key: string;
  size_bytes: number | string;
}

interface DocumentWithStorageKey extends DocumentListRow {
  storage_key: string;
}

export interface IngestionDocumentRow {
  id: string;
  user_id: string;
  storage_key: string;
  mime_type: string;
  filename: string;
  is_active: boolean;
  status: DocumentStatus;
}

export interface ChunkWithEmbedding {
  index: number;
  content: string;
  type: "text" | "table";
  pageStart: number | null;
  pageEnd: number | null;
  tokenCount: number;
  embedding: number[];
}

export interface DeletedDocuments {
  filename: string;
  documentIds: string[];
  storageKeys: string[];
  deletedConversationCount: number;
}

export async function findActiveByFilename(
  userId: string,
  filename: string
): Promise<DocumentWithStorageKey | null> {
  const result = await query<DocumentWithStorageKey>(
    `SELECT d.id, d.filename, d.mime_type, d.size_bytes, d.storage_key, d.content_hash,
            d.version, d.status, d.created_at, d.is_active, d.error_message,
            d.page_count,
            (SELECT COUNT(*)::int FROM chunks c
             WHERE c.document_id = d.id AND c.user_id = d.user_id) AS chunk_count
     FROM documents d
     WHERE d.user_id = $1 AND d.filename = $2 AND d.is_active = TRUE
     LIMIT 1`,
    [userId, filename]
  );
  return result.rows[0] ?? null;
}

export async function findByStorageKeyForUser(
  userId: string,
  storageKey: string
): Promise<DocumentWithStorageKey | null> {
  const result = await query<DocumentWithStorageKey>(
    `SELECT d.id, d.filename, d.mime_type, d.size_bytes, d.storage_key,
            d.content_hash, d.version, d.status, d.created_at, d.is_active,
            d.error_message, d.page_count,
            (SELECT COUNT(*)::int FROM chunks c
             WHERE c.document_id = d.id AND c.user_id = d.user_id) AS chunk_count
     FROM documents d
     WHERE d.user_id = $1 AND d.storage_key = $2
     LIMIT 1`,
    [userId, storageKey]
  );
  return result.rows[0] ?? null;
}

export async function createVersion(params: {
  id: string;
  userId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  contentHash: string;
}): Promise<DocumentRow> {
  return withTransaction(async (client) => {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1::text || ':' || $2::text))",
      [params.userId, params.filename]
    );

    await client.query(
      `UPDATE documents
       SET is_active = FALSE
       WHERE user_id = $1 AND filename = $2 AND is_active = TRUE`,
      [params.userId, params.filename]
    );

    const versionResult = await client.query<{ next_version: number }>(
      `SELECT COALESCE(MAX(version), 0) + 1 AS next_version
       FROM documents
       WHERE user_id = $1 AND filename = $2`,
      [params.userId, params.filename]
    );
    const version = versionResult.rows[0]?.next_version;
    if (version === undefined) {
      throw new Error("Unable to determine document version");
    }

    const result = await client.query<DocumentRow>(
      `INSERT INTO documents (
         id, user_id, filename, mime_type, size_bytes, storage_key,
         content_hash, version, is_active, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, 'processing')
       RETURNING id, filename, mime_type, size_bytes, content_hash, version,
                 status, created_at, is_active, error_message, page_count`,
      [
        params.id,
        params.userId,
        params.filename,
        params.mimeType,
        params.sizeBytes,
        params.storageKey,
        params.contentHash,
        version,
      ]
    );
    const row = result.rows[0];

    if (!row) {
      throw new Error("Document insert returned no row");
    }

    return row;
  });
}

export async function findForIngestion(
  documentId: string
): Promise<IngestionDocumentRow | null> {
  const result = await query<IngestionDocumentRow>(
    `SELECT id, user_id, storage_key, mime_type, filename, is_active, status
     FROM documents
     WHERE id = $1
     LIMIT 1`,
    [documentId]
  );
  return result.rows[0] ?? null;
}

export async function replaceChunksAndMarkReady(
  documentId: string,
  userId: string,
  filename: string,
  chunks: ChunkWithEmbedding[],
  pageCount: number | null
): Promise<boolean> {
  return withTransaction(async (client) => {
    const documentResult = await client.query<{
      version: number;
    }>(
      `SELECT version
       FROM documents
       WHERE id = $1 AND user_id = $2 AND filename = $3
         AND is_active = TRUE AND status = 'processing'
       FOR UPDATE`,
      [documentId, userId, filename]
    );
    const document = documentResult.rows[0];
    if (!document) {
      return false;
    }

    await client.query(
      "DELETE FROM chunks WHERE document_id = $1 AND user_id = $2",
      [documentId, userId]
    );

    for (
      let offset = 0;
      offset < chunks.length;
      offset += CHUNK_INSERT_BATCH_SIZE
    ) {
      const batch = chunks.slice(offset, offset + CHUNK_INSERT_BATCH_SIZE);
      const values: unknown[] = [];
      const rows = batch.map((chunk) => {
        const rowValues = [
          documentId,
          userId,
          chunk.index,
          chunk.content,
          chunk.type,
          chunk.pageStart,
          chunk.pageEnd,
          chunk.tokenCount,
          `[${chunk.embedding.join(",")}]`
        ] as const;
        const parameterStart = values.length + 1;
        values.push(...rowValues);
        const placeholders = rowValues.map((_, valueIndex) => {
          const parameter = `$${parameterStart + valueIndex}`;
          return valueIndex === rowValues.length - 1
            ? `${parameter}::vector`
            : parameter;
        });
        return `(${placeholders.join(", ")})`;
      });

      await client.query(
        `INSERT INTO chunks (
           document_id, user_id, chunk_index, content, chunk_type,
           page_start, page_end, token_count, embedding
         ) VALUES ${rows.join(", ")}`,
        values
      );
    }

    await client.query(
      `DELETE FROM chunks AS chunk
       USING documents AS older
       WHERE chunk.document_id = older.id
         AND chunk.user_id = $1
         AND older.user_id = $1
         AND older.filename = $2
         AND older.id <> $3
         AND older.version < $4`,
      [userId, filename, documentId, document.version]
    );

    const updateResult = await client.query(
      `UPDATE documents
       SET status = 'ready', page_count = $3, error_message = NULL
       WHERE id = $1 AND user_id = $2 AND is_active = TRUE`,
      [documentId, userId, pageCount]
    );
    return updateResult.rowCount !== null && updateResult.rowCount > 0;
  });
}

export async function markFailed(
  documentId: string,
  message: string
): Promise<boolean> {
  const result = await query(
    `UPDATE documents
     SET status = 'failed', error_message = $2
     WHERE id = $1 AND status = 'processing'`,
    [documentId, message.slice(0, ERROR_MESSAGE_MAX_LENGTH)]
  );
  return result.rowCount !== null && result.rowCount > 0;
}

export async function listProcessingDocumentIds(): Promise<string[]> {
  const result = await query<{ id: string }>(
    "SELECT id FROM documents WHERE status = 'processing'"
  );
  return result.rows.map((row) => row.id);
}

export async function listActiveForUser(
  userId: string,
  limit: number,
  offset: number
): Promise<DocumentListRow[]> {
  const result = await query<DocumentListRow>(
    `SELECT d.id, d.filename, d.mime_type, d.size_bytes, d.version,
            d.is_active, d.status, d.error_message, d.page_count, d.created_at,
            (SELECT COUNT(*)::int FROM chunks c
             WHERE c.document_id = d.id AND c.user_id = d.user_id) AS chunk_count
     FROM documents d
     WHERE d.user_id = $1 AND d.is_active = TRUE
     ORDER BY d.created_at DESC, d.id DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  return result.rows;
}

export async function countActiveForUser(userId: string): Promise<number> {
  const result = await query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM documents
     WHERE user_id = $1 AND is_active = TRUE`,
    [userId]
  );
  return result.rows[0]?.total ?? 0;
}

export async function findByIdForUser(
  id: string,
  userId: string
): Promise<DocumentListRow | null> {
  const result = await query<DocumentListRow>(
    `SELECT d.id, d.filename, d.mime_type, d.size_bytes, d.version,
            d.is_active, d.status, d.error_message, d.page_count, d.created_at,
            (SELECT COUNT(*)::int FROM chunks c
             WHERE c.document_id = d.id AND c.user_id = d.user_id) AS chunk_count
     FROM documents d
     WHERE d.id = $1 AND d.user_id = $2
     LIMIT 1`,
    [id, userId]
  );
  return result.rows[0] ?? null;
}

export async function findDocumentFile(
  id: string,
  userId: string
): Promise<DocumentFileRow | null> {
  const result = await query<DocumentFileRow>(
    `SELECT filename, mime_type, storage_key, size_bytes
     FROM documents
     WHERE id = $1 AND user_id = $2
     LIMIT 1`,
    [id, userId]
  );
  return result.rows[0] ?? null;
}

export async function resetFailedToProcessing(
  id: string,
  userId: string
): Promise<DocumentRow | null> {
  const result = await query<DocumentRow>(
    `UPDATE documents
     SET status = 'processing', error_message = NULL
     WHERE id = $1 AND user_id = $2 AND status = 'failed' AND is_active = TRUE
     RETURNING *`,
    [id, userId]
  );
  return result.rows[0] ?? null;
}

export async function deleteAllVersions(
  documentId: string,
  userId: string
): Promise<DeletedDocuments | null> {
  return withTransaction(async (client) => {
    const documentResult = await client.query<{ filename: string }>(
      `SELECT filename
       FROM documents
       WHERE id = $1 AND user_id = $2`,
      [documentId, userId]
    );
    const document = documentResult.rows[0];
    if (!document) {
      return null;
    }

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1::text || ':' || $2::text))",
      [userId, document.filename]
    );

    const conversationsResult = await client.query(
      `DELETE FROM conversations
       WHERE user_id = $1 AND id IN (
         SELECT DISTINCT m.conversation_id
         FROM message_citations mc
         JOIN messages m ON m.id = mc.message_id
         JOIN chunks c ON c.id = mc.chunk_id
         JOIN documents d ON d.id = c.document_id
         WHERE d.user_id = $1 AND d.filename = $2
       )`,
      [userId, document.filename]
    );

    const deletedResult = await client.query<{
      id: string;
      storage_key: string;
    }>(
      `DELETE FROM documents
       WHERE user_id = $1 AND filename = $2
       RETURNING id, storage_key`,
      [userId, document.filename]
    );
    if (deletedResult.rows.length === 0) {
      return null;
    }

    return {
      filename: document.filename,
      documentIds: deletedResult.rows.map((row) => row.id),
      storageKeys: deletedResult.rows.map((row) => row.storage_key),
      deletedConversationCount: conversationsResult.rowCount ?? 0,
    };
  });
}
