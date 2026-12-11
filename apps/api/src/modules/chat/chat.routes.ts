import { RequestHandler, Router } from "express";
import { requireAuth } from "../../middleware/auth";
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

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
};

chatRouter.use(noStore);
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
