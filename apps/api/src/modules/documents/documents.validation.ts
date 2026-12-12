import path from "path";
import { TextDecoder } from "util";
import {
  ALLOWED_UPLOAD_TYPES,
  HTTP_STATUS,
} from "../../config/constants";
import { AppError } from "../../utils/AppError";
import { inspectDocx } from "../../rag/docxCheck";

type AllowedExtension = keyof typeof ALLOWED_UPLOAD_TYPES;

function isAllowedExtension(extension: string): extension is AllowedExtension {
  return Object.hasOwn(ALLOWED_UPLOAD_TYPES, extension);
}

export function validateUpload(
  file: Pick<Express.Multer.File, "buffer">,
  safeName: string
): { mimeType: string; ext: AllowedExtension } {
  if (file.buffer.length === 0) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "File is empty");
  }

  const ext = path.extname(safeName).toLowerCase();
  if (!isAllowedExtension(ext)) {
    if (ext === ".doc" || ext === ".docm") {
      try {
        inspectDocx(file.buffer);
      } catch (error) {
        if (
          !(error instanceof AppError) ||
          error.message !== "File content does not match its type"
        ) {
          throw error;
        }
      }
    }

    throw new AppError(
      HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      "Unsupported file type. Allowed: PDF, DOCX, TXT, MD"
    );
  }

  const mimeType = ALLOWED_UPLOAD_TYPES[ext];

  if (ext === ".pdf") {
    if (!file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-", "ascii"))) {
      throw new AppError(
        HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
        "File content does not match its type"
      );
    }
    return { mimeType, ext };
  }

  if (ext === ".docx") {
    inspectDocx(file.buffer);
    return { mimeType, ext };
  }

  if (file.buffer.includes(0)) {
    throw new AppError(
      HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      "File content does not match its type"
    );
  }

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(file.buffer);
  } catch {
    throw new AppError(
      HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      "File content does not match its type"
    );
  }

  return { mimeType, ext };
}
