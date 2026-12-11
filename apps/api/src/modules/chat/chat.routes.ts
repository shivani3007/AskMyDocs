import { RequestHandler, Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { chatController } from "./chat.controller";
import { chatBodySchema } from "./chat.schema";

export const chatRouter = Router();

const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
};

chatRouter.use(noStore);
chatRouter.use(requireAuth);
chatRouter.post("/", validate(chatBodySchema), chatController);
