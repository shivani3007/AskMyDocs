// Poll processing documents every three seconds.
export const POLL_INTERVAL_MS = 3000;
// Must match the API's MAX_UPLOAD_MB.
export const MAX_UPLOAD_MB = 25;
// Keep supported suffixes aligned with the API's document validation.
export const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"] as const;
// Number of documents requested for each page.
export const LIST_PAGE_SIZE = 50;
// Leave space for multipart framing above the maximum file size.
export const NEXT_PROXY_BODY_LIMIT_MB = MAX_UPLOAD_MB + 1;
// Bytes in one kibibyte for displayed file sizes.
export const BYTES_PER_KILOBYTE = 1024;
// Bytes in one mebibyte for upload validation and displayed file sizes.
export const BYTES_PER_MEGABYTE = BYTES_PER_KILOBYTE * BYTES_PER_KILOBYTE;
// Show the connection warning after three consecutive polling failures.
export const POLL_FAILURE_NOTICE_THRESHOLD = 3;
// Number of placeholder rows shown while the document list loads.
export const DOCUMENT_SKELETON_ROW_COUNT = 3;
// Keep successful upload notifications visible briefly, then remove them.
export const UPLOAD_NOTIFICATION_DURATION_MS = 3500;
