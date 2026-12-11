import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { privateResponse } from "../../middleware/privateResponse";
import { validate } from "../../middleware/validate";
import {
  chatController,
  deleteConversationController,
  getConversationController,
  listConversationsController,
} from "./chat.controller";
import {
  chatBodySchema,
  conversationIdParamSchema,
  conversationsListQuerySchema,
} from "./chat.schema";

export const chatRouter = Router();

chatRouter.use(privateResponse);
chatRouter.use(requireAuth);
chatRouter.get(
  "/conversations",
  validate(conversationsListQuerySchema, "query"),
  listConversationsController
);
chatRouter.get(
  "/conversations/:id",
  validate(conversationIdParamSchema, "params"),
  getConversationController
);
chatRouter.delete(
  "/conversations/:id",
  validate(conversationIdParamSchema, "params"),
  deleteConversationController
);
chatRouter.post("/", validate(chatBodySchema), chatController);
