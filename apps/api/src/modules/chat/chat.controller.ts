import { RequestHandler } from "express";
import { HTTP_STATUS } from "../../config/constants";
import { AppError } from "../../utils/AppError";
import { ChatBody } from "./chat.schema";
import { askQuestion } from "./chat.service";
import type { ChatResponse } from "./chat.service";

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
