import multer from "multer";
import { RequestHandler } from "express";
import { env } from "../config/env";
import { HTTP_STATUS } from "../config/constants";
import { AppError } from "../utils/AppError";

const parseSingleFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_MB * 1024 * 1024,
    files: 1,
  },
}).single("file");

export function multerErrorToAppError(error: multer.MulterError): AppError {
  if (error.code === "LIMIT_FILE_SIZE") {
    return new AppError(
      HTTP_STATUS.PAYLOAD_TOO_LARGE,
      `File too large (max ${env.MAX_UPLOAD_MB} MB)`
    );
  }

  return new AppError(HTTP_STATUS.BAD_REQUEST, error.message);
}

export const uploadSingleFile: RequestHandler = (req, res, next) => {
  parseSingleFile(req, res, (error) => {
    if (!error) {
      next();
      return;
    }

    next(
      error instanceof multer.MulterError
        ? multerErrorToAppError(error)
        : error
    );
  });
};
