// src/config/constants.ts

/** bcrypt work factor. Higher = slower to brute-force, but slower to log in. */
export const BCRYPT_COST = 12;

/** bcrypt ignores everything after 72 bytes, so longer passwords are rejected. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;
export const EMAIL_MAX_LENGTH = 254;


/** HTTP Status for Error  */
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
  ACCEPTED: 202,
} as const;

export const ALLOWED_UPLOAD_TYPES = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
} as const;

/** Safe response content types keyed by the MIME type stored at upload time. */
export const ORIGINAL_FILE_CONTENT_TYPES = {
  "application/pdf": "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain": "text/plain; charset=utf-8",
  "text/markdown": "text/plain; charset=utf-8",
} as const;

/** MIME types that may be rendered in an authenticated inline response. */
export const VIEWABLE_INLINE_TYPES = [
  "application/pdf",
  "text/plain",
  "text/markdown",
] as const;

/** Maximum number of characters rendered in the original text preview. */
export const TEXT_PREVIEW_MAX_CHARS = 200_000;

/** Maximum error-code characters included in original-file storage logs. */
export const ORIGINAL_FILE_LOG_ERROR_CODE_MAX_LENGTH = 32;

/** Maximum declared uncompressed size of a DOCX archive, in mebibytes. */
export const DOCX_MAX_UNCOMPRESSED_MB = 100;
/** Maximum number of entries accepted in a DOCX archive. */
export const DOCX_MAX_ENTRIES = 2000;
/** Maximum HTML output size accepted from DOCX conversion. */
export const DOCX_MAX_TEXT_CHARS = 5_000_000;

export const FILENAME_MAX_LENGTH = 255;

/** Default page size for the user's active documents. */
export const DOCUMENTS_LIST_DEFAULT_LIMIT = 50;
/** Maximum page size for the user's active documents. */
export const DOCUMENTS_LIST_MAX_LIMIT = 100;

/** Target token count for each text chunk. */
export const CHUNK_TARGET_TOKENS = 500;
/** Maximum estimated tokens allowed in a text chunk. */
export const CHUNK_MAX_TOKENS = 700;
/** Approximate text overlap between consecutive text chunks. */
export const CHUNK_OVERLAP_TOKENS = 75;
/** Minimum estimated tokens before merging a final text chunk. */
export const CHUNK_MIN_TOKENS = 40;
/** Maximum estimated tokens allowed in each table chunk. */
export const TABLE_CHUNK_MAX_TOKENS = 800;
/** Approximate characters per token; this is a rough estimate. */
export const CHARS_PER_TOKEN = 4;
/** Maximum number of pages accepted from one PDF. */
export const MAX_PDF_PAGES = 300;
/** Maximum number of chunks accepted from one document. */
export const MAX_CHUNKS_PER_DOCUMENT = 2000;
/** Minimum extracted PDF characters required to reject likely scans. */
export const MIN_EXTRACTED_CHARS = 20;
/** Number of leading chunks shown by the inspection script. */
export const INSPECT_PREVIEW_CHUNKS = 3;
/** Maximum characters displayed for each preview chunk. */
export const INSPECT_PREVIEW_CHARS = 200;
/** Maximum chunk characters displayed by the retrieval inspection script. */
export const INSPECT_RETRIEVAL_PREVIEW_CHARS = 150;

/** Vertical tolerance used to group PDF text items into lines. */
export const PDF_LINE_Y_TOLERANCE = 2.5;
/** Gap multiple required to split adjacent PDF text items into cells. */
export const PDF_CELL_GAP_MULTIPLIER = 1.5;
/** Gap multiple used when deciding if adjacent PDF items need a space. */
export const PDF_ITEM_SPACE_GAP_MULTIPLIER = 0.25;
/** Minimum cells required for a PDF line to be considered tabular. */
export const PDF_TABLE_MIN_CELLS = 3;
/** Minimum consecutive PDF table rows required for a table block. */
export const PDF_TABLE_MIN_ROWS = 2;
/** Gap multiple that starts a new PDF text paragraph. */
export const PDF_PARAGRAPH_GAP_MULTIPLIER = 1.6;
/** Embedding dimensions; must match vector(1536) in db/init.sql. */
export const EMBEDDING_DIMENSIONS = 1536;
/** Number of texts sent in each embedding request. */
export const EMBEDDING_BATCH_SIZE = 64;
/** Maximum wait for a single embedding provider request. */
export const GEMINI_REQUEST_TIMEOUT_MS = 60_000;
/** Number of automatic retries for embedding provider requests. */
export const GEMINI_MAX_RETRIES = 3;
/** Number of chunk rows inserted per SQL statement. */
export const CHUNK_INSERT_BATCH_SIZE = 100;
/** Maximum number of ingestion jobs processed at once. */
export const INGESTION_CONCURRENCY = 2;
/** Maximum persisted length of a user-safe ingestion error. */
export const ERROR_MESSAGE_MAX_LENGTH = 500;
/** Maximum wait for queued ingestion during shutdown. */
export const INGESTION_SHUTDOWN_TIMEOUT_MS = 10_000;
/** Number of attempts to remove a deleted document's stored file. */
export const STORAGE_REMOVE_MAX_ATTEMPTS = 3;
/** Delay between attempts to remove a deleted document's stored file. */
export const STORAGE_REMOVE_RETRY_DELAY_MS = 200;
/** Maximum accepted question length. */
export const QUESTION_MAX_LENGTH = 2000;
/** Maximum conversation title length. */
export const CONVERSATION_TITLE_MAX_LENGTH = 80;
/** Maximum vector candidates retrieved before hybrid ranking. */
export const RETRIEVAL_VECTOR_CANDIDATES = 20;
/** Maximum keyword candidates retrieved before hybrid ranking. */
export const RETRIEVAL_KEYWORD_CANDIDATES = 20;
/** Maximum number of chunks returned to the chat service. */
export const RETRIEVAL_FINAL_K = 8;
/** Reciprocal rank fusion smoothing constant. */
export const RRF_K = 60;
/** Starting vector similarity cutoff; tune with scripts/inspect-retrieval.ts. */
export const MIN_VECTOR_SIMILARITY = 0.5;
/** HNSW search breadth used for vector retrieval. */
export const HNSW_EF_SEARCH = 100;
/** Maximum citation excerpt length. */
export const CITATION_SNIPPET_CHARS = 240;
/** Number of prior messages included in a chat prompt. */
export const CHAT_HISTORY_MESSAGES = 6;
/** Maximum characters retained from each prior message. */
export const CHAT_HISTORY_MESSAGE_MAX_LENGTH = 2000;
/** Maximum wait for a Gemini chat completion request. */
export const LLM_REQUEST_TIMEOUT_MS = 60_000;
/** Low sampling temperature for document-grounded answers. */
export const LLM_TEMPERATURE = 0.1;
/** Number of prior user questions available to follow-up rewriting. */
export const REWRITE_HISTORY_USER_QUESTIONS = 3;
/** Maximum characters retained from the latest answered assistant message. */
export const REWRITE_ASSISTANT_CHARS = 400;
/** Maximum wait for a Gemini follow-up rewrite request. */
export const REWRITE_TIMEOUT_MS = 8_000;
/** Maximum output tokens for a standalone search query. */
export const REWRITE_MAX_OUTPUT_TOKENS = 256;
/** Keep it fast; this is a tiny task. */
export const REWRITE_THINKING_LEVEL = "LOW" as const;
/** Maximum attempts for a rewrite request; one disables retries. */
export const REWRITE_HTTP_ATTEMPTS = 1;
/** User-safe response when retrieved documents do not answer the question. */
export const NO_ANSWER_MESSAGE =
  "I couldn't find the answer to that in your documents.";
/** Default page size for conversation history listings. */
export const CONVERSATIONS_LIST_DEFAULT_LIMIT = 30;
/** Maximum page size for conversation history listings. */
export const CONVERSATIONS_LIST_MAX_LIMIT = 100;
/** Maximum messages returned when loading a conversation. */
export const CONVERSATION_MESSAGES_MAX = 200;