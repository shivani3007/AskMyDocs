import { ErrorRequestHandler, RequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { HTTP_STATUS } from "../config/constants";
import { AppError } from "../utils/AppError";
import { multerErrorToAppError } from "./upload";

export const notFound: RequestHandler = (_req, res) => {
  res.status(HTTP_STATUS.NOT_FOUND).json({ error: "Not found", path: _req.originalUrl });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const appError = multerErrorToAppError(err);
    res.status(appError.statusCode).json({ error: appError.message });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({
      error: "Validation failed",
      details: err.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  console.error(err);
  res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
    error: "Internal server error",
  });
};
