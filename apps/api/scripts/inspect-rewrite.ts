import { env } from "../src/config/env";
import { CHAT_HISTORY_MESSAGES } from "../src/config/constants";
import { findUserByEmail } from "../src/modules/auth/auth.repository";
import {
  findConversationForUser,
  getRecentMessages,
} from "../src/modules/chat/chat.repository";
import { rewriteQuestion } from "../src/rag/rewrite";

async function main(): Promise<void> {
  if (env.NODE_ENV === "production") {
    console.error("inspect-rewrite is disabled in production");
    process.exitCode = 1;
    return;
  }

  const [email, conversationId, ...questionParts] = process.argv.slice(2);
  const question = questionParts.join(" ").trim();
  if (!email || !conversationId || !question) {
    console.error(
      'Usage: npm run inspect-rewrite -- <user-email> <conversation-id> "<follow-up question>"'
    );
    process.exitCode = 1;
    return;
  }

  try {
    const user = await findUserByEmail(email.trim().toLowerCase());
    if (!user) {
      console.error("User not found");
      process.exitCode = 1;
      return;
    }

    const conversation = await findConversationForUser(
      conversationId,
      user.id
    );
    if (!conversation) {
      console.error("Conversation not found for this user");
      process.exitCode = 1;
      return;
    }

    const history = await getRecentMessages(
      conversationId,
      user.id,
      CHAT_HISTORY_MESSAGES
    );
    const rewritten = await rewriteQuestion(question, history);
    console.log(`Original query: ${question}`);
    console.log(`Rewritten query: ${rewritten}`);
  } catch {
    console.error("Could not inspect query rewrite");
    process.exitCode = 1;
  }
}

void main();
