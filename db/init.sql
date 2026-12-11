-- =====================================================================
-- Chat With Your Documents: PostgreSQL + pgvector schema
-- Put this in db/init.sql (docker-entrypoint-initdb.d runs it on first start)
-- Embedding dimension 1536 = Gemini embedding outputDimensionality.
-- If you use another model, change vector(1536) to match it.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()

-- ---------------------------------------------------------------------
-- USERS
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,                 -- bcrypt / argon2, never plain text
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- DOCUMENTS (one row per uploaded file VERSION)
-- Versioning rule: uploading the same filename again creates a new row
-- (version + 1), marks it active, and marks the previous version inactive.
-- Retrieval only ever searches active + ready documents.
-- ---------------------------------------------------------------------
CREATE TYPE document_status AS ENUM ('processing', 'ready', 'failed');

CREATE TABLE documents (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename       TEXT NOT NULL,
  mime_type      TEXT NOT NULL,
  size_bytes     BIGINT NOT NULL,
  storage_key    TEXT NOT NULL,                 -- path on disk / MinIO / S3 key
  content_hash   TEXT NOT NULL,                 -- sha256: detect identical re-uploads
  version        INTEGER NOT NULL DEFAULT 1,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE, -- FALSE = superseded by newer version
  status         document_status NOT NULL DEFAULT 'processing',
  error_message  TEXT,                          -- filled when status = 'failed'
  page_count     INTEGER,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, filename, version)
);

-- Only ONE active version per (user, filename)
CREATE UNIQUE INDEX uq_documents_one_active
  ON documents (user_id, filename) WHERE is_active;

CREATE INDEX idx_documents_user ON documents (user_id);

-- ---------------------------------------------------------------------
-- CHUNKS (the searchable pieces + their embeddings)
-- user_id is denormalised on purpose: every search can filter by it
-- directly, so privacy does not depend on a join being written correctly.
-- ---------------------------------------------------------------------
CREATE TYPE chunk_type AS ENUM ('text', 'table');

CREATE TABLE chunks (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id    UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chunk_index    INTEGER NOT NULL,              -- order inside the document
  content        TEXT NOT NULL,
  chunk_type     chunk_type NOT NULL DEFAULT 'text',
  page_start     INTEGER,                       -- for citations
  page_end       INTEGER,
  token_count    INTEGER,
  embedding      vector(1536) NOT NULL,
  -- full-text column for hybrid search (exact words, numbers, IDs in tables)
  tsv            tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, chunk_index)
);

CREATE INDEX idx_chunks_user      ON chunks (user_id);
CREATE INDEX idx_chunks_document  ON chunks (document_id);
CREATE INDEX idx_chunks_tsv       ON chunks USING GIN (tsv);
CREATE INDEX idx_chunks_embedding ON chunks USING hnsw (embedding vector_cosine_ops);

-- ---------------------------------------------------------------------
-- CHAT
-- ---------------------------------------------------------------------
CREATE TABLE conversations (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_conversations_user ON conversations (user_id);

CREATE TYPE message_role AS ENUM ('user', 'assistant');

CREATE TABLE messages (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role             message_role NOT NULL,
  content          TEXT NOT NULL,
  answered         BOOLEAN,                     -- FALSE when the app said "I don't know"
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_messages_conversation ON messages (conversation_id, created_at);

-- Which chunks backed an assistant answer (powers the citations in the UI).
-- ON DELETE CASCADE on chunk_id: delete a document and its citations vanish too.
CREATE TABLE message_citations (
  message_id     UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  chunk_id       UUID NOT NULL REFERENCES chunks(id)   ON DELETE CASCADE,
  rank           INTEGER NOT NULL,
  score          REAL,
  PRIMARY KEY (message_id, chunk_id)
);

-- =====================================================================
-- QUERIES YOU WILL NEED (reference, not executed)
-- =====================================================================

-- 1) Upload a new version of an existing file (inside one transaction):
--    UPDATE documents SET is_active = FALSE
--     WHERE user_id = $1 AND filename = $2 AND is_active;
--    INSERT INTO documents (user_id, filename, ..., version)
--     VALUES ($1, $2, ..., (SELECT COALESCE(MAX(version),0)+1
--                             FROM documents WHERE user_id=$1 AND filename=$2));
--    (Optional: DELETE the old version's chunks to save space.)

-- 2) Vector search, private + only latest versions ($2 = query embedding):
--    SELECT c.id, c.content, c.page_start, c.page_end, d.filename,
--           1 - (c.embedding <=> $2) AS score
--      FROM chunks c
--      JOIN documents d ON d.id = c.document_id
--     WHERE c.user_id = $1          -- PRIVACY: never skip this
--       AND d.is_active
--       AND d.status = 'ready'
--     ORDER BY c.embedding <=> $2
--     LIMIT 8;

-- 3) Keyword half of hybrid search:
--    SELECT c.id, ts_rank(c.tsv, websearch_to_tsquery('english', $2)) AS score
--      FROM chunks c JOIN documents d ON d.id = c.document_id
--     WHERE c.user_id = $1 AND d.is_active AND d.status = 'ready'
--       AND c.tsv @@ websearch_to_tsquery('english', $2)
--     ORDER BY score DESC LIMIT 8;
--    Merge the two ranked lists with Reciprocal Rank Fusion in code.

-- 4) Delete a document completely (chunks + embeddings + citations cascade):
--    DELETE FROM documents WHERE id = $1 AND user_id = $2;
--    ...then delete the file at storage_key from disk / MinIO / S3.