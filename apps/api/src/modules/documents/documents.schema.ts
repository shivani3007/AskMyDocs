import path from "path";
import { z } from "zod";
import {
  DOCUMENTS_LIST_DEFAULT_LIMIT,
  DOCUMENTS_LIST_MAX_LIMIT,
  FILENAME_MAX_LENGTH,
  HTTP_STATUS,
} from "../../config/constants";
import { AppError } from "../../utils/AppError";

export const listQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(DOCUMENTS_LIST_MAX_LIMIT)
    .default(DOCUMENTS_LIST_DEFAULT_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
});

export const documentIdParamSchema = z.object({
  id: z.string().pipe(z.uuid({ error: "Invalid document id" })),
});

export const originalQuerySchema = z.object({
  download: z
    .unknown()
    .optional()
    .transform((value) => value === "1" || value === "true"),
});

export const uploadSessionSchema = z.object({
  filename: z.string().min(1).max(1024),
  sizeBytes: z.number().int().positive(),
});

export const uploadCompleteSchema = z.object({
  filename: z.string().min(1).max(1024),
  storageKey: z.string().min(1).max(512),
});

export type ListQuery = z.infer<typeof listQuerySchema>;
export type DocumentIdParams = z.infer<typeof documentIdParamSchema>;
export type OriginalQuery = z.infer<typeof originalQuerySchema>;
export type UploadSessionInput = z.infer<typeof uploadSessionSchema>;
export type UploadCompleteInput = z.infer<typeof uploadCompleteSchema>;

export function sanitizeFilename(
  original: string,
  encoding: "latin1" | "utf8" = "latin1"
): string {
  const decoded =
    encoding === "latin1"
      ? Buffer.from(original, "latin1").toString("utf8")
      : original;
  const filename = path.posix
    .basename(decoded.replace(/\\/g, "/"))
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .trim()
    .replace(/\s+/g, " ");
  const extension = path.extname(filename);
  const onlyExtension =
    filename === "." ||
    filename === ".." ||
    (!extension && /^\.[^.]+$/.test(filename));
  const base = extension
    ? filename.slice(0, -extension.length)
    : filename;
  const extensionLength = Array.from(extension).length;

  if (!filename || onlyExtension || !base || extensionLength >= FILENAME_MAX_LENGTH) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "Invalid file name");
  }

  const truncatedBase = Array.from(base)
    .slice(0, FILENAME_MAX_LENGTH - extensionLength)
    .join("")
    .trimEnd();
  const safeName = `${truncatedBase}${extension}`;

  if (!truncatedBase || (!extension && /^\.[^.]+$/.test(safeName))) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "Invalid file name");
  }

  return safeName;
}
