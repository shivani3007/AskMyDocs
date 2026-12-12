// Poll processing documents every three seconds.
export const POLL_INTERVAL_MS = 3000;
// Must match the API's MAX_UPLOAD_MB.
export const MAX_UPLOAD_MB = 4;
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
// Maximum accepted chat question length; must match the API.
export const QUESTION_MAX_LENGTH = 2000;
// Maximum time to wait for a non-streaming chat answer.
export const CHAT_REQUEST_TIMEOUT_MS = 90000;
// Maximum source snippet length shown before expanding.
export const SNIPPET_PREVIEW_CHARS = 160;
// Keep original text previews within a readable and responsive size.
export const TEXT_PREVIEW_MAX_CHARS = 200_000;
// Number of conversations requested on each sidebar page.
export const CONVERSATIONS_PAGE_SIZE = 30;
// Maximum document records checked for chat availability and processing status.
export const CHAT_DOCUMENTS_PREVIEW_LIMIT = 100;
// Delay before showing the longer chat wait message.
export const STILL_WORKING_AFTER_MS = 8000;
// Backend conversation titles are limited to this many characters.
export const CONVERSATION_TITLE_MAX_LENGTH = 80;
// Successful chat exchanges add one user and one assistant message.
export const MESSAGES_PER_EXCHANGE = 2;
// Keep the chat composer near six lines before it scrolls internally.
export const CHAT_TEXTAREA_MAX_HEIGHT_PX = 168;
// Treat content within this distance of the bottom as following the latest message.
export const CHAT_SCROLL_BOTTOM_THRESHOLD_PX = 96;
// Show the question length counter after this fraction of the allowed length.
export const QUESTION_COUNTER_THRESHOLD = 0.8;
// Maximum time to wait for the server-side session check.
export const AUTH_CHECK_TIMEOUT_MS = 5000;
