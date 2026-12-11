import { z } from "zod";
import { QUESTION_MAX_LENGTH } from "../../config/constants";

export const chatBodySchema = z.object({
  question: z.string().trim().min(1).max(QUESTION_MAX_LENGTH),
  conversationId: z.string().pipe(z.uuid()).optional(),
});

export type ChatBody = z.infer<typeof chatBodySchema>;
