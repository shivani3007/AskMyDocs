import { z } from "zod";
import {
  CONVERSATIONS_LIST_DEFAULT_LIMIT,
  CONVERSATIONS_LIST_MAX_LIMIT,
  QUESTION_MAX_LENGTH,
} from "../../config/constants";

export const chatBodySchema = z.object({
  question: z.string().trim().min(1).max(QUESTION_MAX_LENGTH),
  conversationId: z.string().pipe(z.uuid()).optional(),
});

export const conversationsListQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(CONVERSATIONS_LIST_MAX_LIMIT)
    .default(CONVERSATIONS_LIST_DEFAULT_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
});

export const conversationIdParamSchema = z.object({
  id: z.string().pipe(z.uuid({ error: "Invalid conversation id" })),
});

export type ChatBody = z.infer<typeof chatBodySchema>;
export type ConversationsListQuery = z.infer<
  typeof conversationsListQuerySchema
>;
export type ConversationIdParams = z.infer<
  typeof conversationIdParamSchema
>;
