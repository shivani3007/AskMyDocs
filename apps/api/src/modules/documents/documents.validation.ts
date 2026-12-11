import path from "path";
import { TextDecoder } from "util";
import {
  ALLOWED_UPLOAD_TYPES,
  HTTP_STATUS,
} from "../../config/constants";
import { AppError } from "../../utils/AppError";

type AllowedExtension = keyof typeof ALLOWED_UPLOAD_TYPES;

function isAllowedExtension(extension: string): extension is AllowedExtension {
  return Object.hasOwn(ALLOWED_UPLOAD_TYPES, extension);
}

export function validateUpload(
  file: Express.Multer.File,
  safeName: string
): { mimeType: string; ext: AllowedExtension } {
  if (file.buffer.length === 0) {
    throw new AppError(HTTP_STATUS.BAD_REQUEST, "File is empty");
  }

  const ext = path.extname(safeName).toLowerCase();
  if (!isAllowedExtension(ext)) {
    throw new AppError(
      HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      "Unsupported file type. Allowed: PDF, TXT, MD"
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
