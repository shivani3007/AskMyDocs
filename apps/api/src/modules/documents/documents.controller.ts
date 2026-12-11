import { RequestHandler } from "express";
import { HTTP_STATUS } from "../../config/constants";
import { AppError } from "../../utils/AppError";
import {
  getDocument,
  listDocuments,
  retryDocument,
  deleteDocument,
  uploadDocument,
} from "./documents.service";
import type { PublicDocument } from "./documents.service";
import type { DocumentIdParams, ListQuery } from "./documents.schema";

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
