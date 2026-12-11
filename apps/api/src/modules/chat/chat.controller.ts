import { RequestHandler } from "express";
import { HTTP_STATUS } from "../../config/constants";
import { AppError } from "../../utils/AppError";
import {
  ChatBody,
  ConversationIdParams,
  ConversationsListQuery,
} from "./chat.schema";
import {
  askQuestion,
  deleteConversation,
  getConversation,
  listConversations,
} from "./chat.service";
import type { ChatResponse } from "./chat.service";
import type { ConversationListItem } from "./chat.repository";

export const chatController: RequestHandler<
  Record<string, never>,
  ChatResponse,
  ChatBody
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const result = await askQuestion(req.user.id, req.body);
  res.status(HTTP_STATUS.OK).json(result);
};

export const listConversationsController: RequestHandler<
  Record<string, string>,
  { conversations: ConversationListItem[]; total: number },
  unknown,
  unknown,
  { query: ConversationsListQuery }
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const { limit, offset } = res.locals.query;
  const result = await listConversations(req.user.id, limit, offset);
  res.status(HTTP_STATUS.OK).json(result);
};

export const getConversationController: RequestHandler<
  Record<string, string>,
  Awaited<ReturnType<typeof getConversation>>,
  unknown,
  unknown,
  { params: ConversationIdParams }
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const result = await getConversation(req.user.id, res.locals.params.id);
  res.status(HTTP_STATUS.OK).json(result);
};

export const deleteConversationController: RequestHandler<
  Record<string, string>,
  { message: string },
  unknown,
  unknown,
  { params: ConversationIdParams }
> = async (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  await deleteConversation(req.user.id, res.locals.params.id);
  res.status(HTTP_STATUS.OK).json({ message: "Conversation deleted" });
};
