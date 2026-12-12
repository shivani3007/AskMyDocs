import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { privateResponse } from "../../middleware/privateResponse";
import { uploadSingleFile } from "../../middleware/upload";
import { validate } from "../../middleware/validate";
import {
  completeBlobUploadController,
  createBlobUploadUrlController,
  createUploadSessionController,
  deleteDocumentController,
  getDocumentController,
  getOriginalFileController,
  listDocumentsController,
  retryDocumentController,
  uploadDocumentController,
} from "./documents.controller";
import {
  documentIdParamSchema,
  listQuerySchema,
  originalQuerySchema,
  uploadCompleteSchema,
  uploadSessionSchema,
} from "./documents.schema";

export const documentsRouter = Router();

documentsRouter.use(privateResponse);
documentsRouter.use(requireAuth);
documentsRouter.get(
  "/",
  validate(listQuerySchema, "query"),
  listDocumentsController
);
documentsRouter.post(
  "/upload-session",
  validate(uploadSessionSchema),
  createUploadSessionController
);
documentsRouter.post("/blob-upload", createBlobUploadUrlController);
documentsRouter.post(
  "/upload-complete",
  validate(uploadCompleteSchema),
  completeBlobUploadController
);
documentsRouter.post("/", uploadSingleFile, uploadDocumentController);
documentsRouter.get(
  "/:id/file",
  validate(documentIdParamSchema, "params"),
  validate(originalQuerySchema, "query"),
  getOriginalFileController
);
documentsRouter.get(
  "/:id",
  validate(documentIdParamSchema, "params"),
  getDocumentController
);
documentsRouter.post(
  "/:id/retry",
  validate(documentIdParamSchema, "params"),
  retryDocumentController
);
documentsRouter.delete(
  "/:id",
  validate(documentIdParamSchema, "params"),
  deleteDocumentController
);
