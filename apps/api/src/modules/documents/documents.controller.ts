import { RequestHandler } from "express";
import { issueSignedToken } from "@vercel/blob";
import {
  handleUploadPresigned,
  type HandleUploadPresignedBody,
} from "@vercel/blob/client";
import { HTTP_STATUS } from "../../config/constants";
import { env } from "../../config/env";
import { AppError } from "../../utils/AppError";
import { isVercelBlobEnabled } from "../../storage";
import type { OriginalFileDependencies } from "./documents.service";
import {
  createDocumentUploadSession,
  getBlobUploadContentType,
  getDocument,
  getOriginalFile,
  listDocuments,
  retryDocument,
  deleteDocument,
  uploadDocument,
  uploadDocumentFromStorage,
} from "./documents.service";
import type { PublicDocument } from "./documents.service";
import type {
  DocumentIdParams,
  ListQuery,
  OriginalQuery,
  UploadCompleteInput,
  UploadSessionInput,
} from "./documents.schema";

const BLOB_UPLOAD_URL_TTL_MS = 10 * 60 * 1000;

export const createUploadSessionController: RequestHandler<
  Record<string, string>,
  ReturnType<typeof createDocumentUploadSession>,
  UploadSessionInput
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  res.status(HTTP_STATUS.OK).json(
    createDocumentUploadSession(
      req.user.id,
      req.body.filename,
      req.body.sizeBytes
    )
  );
};

export const createBlobUploadUrlController: RequestHandler<
  Record<string, string>,
  unknown,
  HandleUploadPresignedBody
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }
  if (!isVercelBlobEnabled) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Upload endpoint not found");
  }

  const userId = req.user.id;
  const maxFileSize = env.MAX_UPLOAD_MB * 1024 * 1024;
  const result = await handleUploadPresigned({
    body: req.body,
    request: req,
    getSignedToken: async (pathname) => {
      const contentType = getBlobUploadContentType(userId, pathname);
      const validUntil = Date.now() + BLOB_UPLOAD_URL_TTL_MS;
      const token = await issueSignedToken({
        pathname,
        operations: ["put"],
        allowedContentTypes: [contentType],
        maximumSizeInBytes: maxFileSize,
        validUntil,
      });

      return {
        token,
        urlOptions: {
          allowedContentTypes: [contentType],
          maximumSizeInBytes: maxFileSize,
          validUntil,
          addRandomSuffix: false,
          allowOverwrite: false,
        },
      };
    },
  });
  res.status(HTTP_STATUS.OK).json(result);
};

export const completeBlobUploadController: RequestHandler<
  Record<string, string>,
  { document: PublicDocument; duplicate?: boolean },
  UploadCompleteInput
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const result = await uploadDocumentFromStorage(
    req.user.id,
    req.body.storageKey,
    req.body.filename
  );
  res.status(result.duplicate ? HTTP_STATUS.OK : HTTP_STATUS.CREATED).json({
    document: result.document,
    ...(result.duplicate ? { duplicate: true } : {}),
  });
};

export const uploadDocumentController: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  if (!req.file) {
    throw new AppError(
      HTTP_STATUS.BAD_REQUEST,
      'No file uploaded (use the form field "file")'
    );
  }

  const result = await uploadDocument(req.user.id, req.file);
  if (result.duplicate) {
    res.status(HTTP_STATUS.OK).json({
      document: result.document,
      duplicate: true,
    });
    return;
  }

  res.status(HTTP_STATUS.CREATED).json({ document: result.document });
};

export const listDocumentsController: RequestHandler<
  Record<string, string>,
  { documents: PublicDocument[]; total: number },
  unknown,
  unknown,
  { query: ListQuery }
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const { limit, offset } = res.locals.query;
  const result = await listDocuments(req.user.id, limit, offset);
  res.status(HTTP_STATUS.OK).json(result);
};

export const getDocumentController: RequestHandler<
  Record<string, string>,
  { document: PublicDocument },
  unknown,
  unknown,
  { params: DocumentIdParams }
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const document = await getDocument(req.user.id, res.locals.params.id);
  res.status(HTTP_STATUS.OK).json({ document });
};

function contentDisposition(filename: string, inline: boolean): string {
  const safeFilename =
    filename
      .replace(/[\u0000-\u001f\u007f-\u009f"\\/]/g, "")
      .trim() || "file";
  const asciiFallback = safeFilename.replace(/[^\x20-\x7e]/g, "_");
  const encodedFilename = encodeURIComponent(safeFilename).replace(
    /[!'()*]/g,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `${inline ? "inline" : "attachment"}; filename="${asciiFallback}"; filename*=UTF-8''${encodedFilename}`;
}

export function createOriginalFileController(
  dependencies?: OriginalFileDependencies
): RequestHandler<
  Record<string, string>,
  Buffer,
  unknown,
  unknown,
  { params: DocumentIdParams; query: OriginalQuery }
> {
  return async (req, res) => {
    if (!req.user) {
      throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
    }

    const file = await getOriginalFile(
      req.user.id,
      res.locals.params.id,
      res.locals.query.download,
      dependencies
    );
    const contentSecurityPolicy =
      file.contentType === "application/pdf"
        ? "frame-ancestors 'self'"
        : "default-src 'none'; sandbox";

    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Length", file.buffer.length);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Disposition",
      contentDisposition(file.filename, file.inline)
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Vary", "Cookie");
    res.setHeader("Content-Security-Policy", contentSecurityPolicy);
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.status(HTTP_STATUS.OK).send(file.buffer);
  };
}

export const getOriginalFileController = createOriginalFileController();

export const retryDocumentController: RequestHandler<
  Record<string, string>,
  { document: PublicDocument },
  unknown,
  unknown,
  { params: DocumentIdParams }
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const document = await retryDocument(req.user.id, res.locals.params.id);
  res.status(HTTP_STATUS.ACCEPTED).json({ document });
};

export const deleteDocumentController: RequestHandler<
  Record<string, string>,
  { message: string; deletedConversations: number },
  unknown,
  unknown,
  { params: DocumentIdParams }
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const deletedConversations = await deleteDocument(
    req.user.id,
    res.locals.params.id
  );
  res.status(HTTP_STATUS.OK).json({
    message: "File deleted successfully",
    deletedConversations,
  });
};
