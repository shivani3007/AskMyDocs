import { query, withTransaction } from "../../db/pool";
import { CONVERSATION_TITLE_MAX_LENGTH, HTTP_STATUS } from "../../config/constants";
import { AppError } from "../../utils/AppError";

export interface ConversationRow {
  id: string;
  title: string | null;
  created_at: Date;
}

export interface RecentMessageRow {
  role: "user" | "assistant";
  content: string;
  created_at: Date;
}

export interface PersistedCitation {
  chunkId: string;
  score: number;
}

export interface SaveExchangeInput {
  userId: string;
  conversationId: string | null;
  title: string;
  question: string;
  answer: string;
  answered: boolean;
  citations: PersistedCitation[];
}

export interface SavedExchange {
  conversationId: string;
  conversationCreatedAt: Date;
  userMessage: { id: string; createdAt: Date };
  assistantMessage: { id: string; createdAt: Date };
}

interface MessageInsertRow {
  id: string;
  created_at: Date;
}

export async function findConversationForUser(
  conversationId: string,
  userId: string
): Promise<ConversationRow | null> {
  const result = await query<ConversationRow>(
    `SELECT id, title, created_at
     FROM conversations
     WHERE id = $1 AND user_id = $2
     LIMIT 1`,
    [conversationId, userId]
  );
  return result.rows[0] ?? null;
}

export async function getRecentMessages(
  conversationId: string,
  userId: string,
  limit: number
): Promise<RecentMessageRow[]> {
  const result = await query<RecentMessageRow>(
    `SELECT recent.role, recent.content, recent.created_at
     FROM (
       SELECT m.role, m.content, m.created_at, m.id
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.conversation_id = $1 AND c.user_id = $2
       ORDER BY m.created_at DESC,
                CASE WHEN m.role = 'assistant' THEN 1 ELSE 0 END DESC,
                m.id DESC
       LIMIT $3
     ) AS recent
     ORDER BY recent.created_at ASC,
              CASE WHEN recent.role = 'user' THEN 0 ELSE 1 END ASC,
              recent.id ASC`,
    [conversationId, userId, limit]
  );
  return result.rows;
}

export async function saveExchange(
  exchange: SaveExchangeInput
): Promise<SavedExchange> {
  return withTransaction(async (client) => {
    let conversationId = exchange.conversationId;
    let conversationCreatedAt: Date;

    if (conversationId === null) {
      const conversationResult = await client.query<ConversationRow>(
        `INSERT INTO conversations (user_id, title)
         VALUES ($1, $2)
         RETURNING id, title, created_at`,
        [
          exchange.userId,
          exchange.title.slice(0, CONVERSATION_TITLE_MAX_LENGTH),
        ]
      );
      const conversation = conversationResult.rows[0];
      if (!conversation) {
        throw new Error("Conversation insert returned no row");
      }
      conversationId = conversation.id;
      conversationCreatedAt = conversation.created_at;
    } else {
      const conversationResult = await client.query<ConversationRow>(
        `SELECT id, title, created_at
         FROM conversations
         WHERE id = $1 AND user_id = $2
         FOR UPDATE`,
        [conversationId, exchange.userId]
      );
      const conversation = conversationResult.rows[0];
      if (!conversation) {
        throw new AppError(HTTP_STATUS.NOT_FOUND, "Conversation not found");
      }
      conversationCreatedAt = conversation.created_at;
    }

    const userMessageResult = await client.query<MessageInsertRow>(
      `INSERT INTO messages (conversation_id, role, content, answered)
       SELECT c.id, 'user', $3, NULL
       FROM conversations c
       WHERE c.id = $1 AND c.user_id = $2
       RETURNING id, created_at`,
      [conversationId, exchange.userId, exchange.question]
    );
    const userMessage = userMessageResult.rows[0];
    if (!userMessage) {
      throw new AppError(HTTP_STATUS.NOT_FOUND, "Conversation not found");
    }

    const assistantMessageResult = await client.query<MessageInsertRow>(
      `INSERT INTO messages (conversation_id, role, content, answered)
       SELECT c.id, 'assistant', $3, $4
       FROM conversations c
       WHERE c.id = $1 AND c.user_id = $2
       RETURNING id, created_at`,
      [
        conversationId,
        exchange.userId,
        exchange.answer,
        exchange.answered,
      ]
    );
    const assistantMessage = assistantMessageResult.rows[0];
    if (!assistantMessage) {
      throw new AppError(HTTP_STATUS.NOT_FOUND, "Conversation not found");
    }

    for (const [index, citation] of exchange.citations.entries()) {
      const citationResult = await client.query(
        `INSERT INTO message_citations (message_id, chunk_id, rank, score)
         SELECT $1, c.id, $3, $4
         FROM chunks c
         JOIN documents d ON d.id = c.document_id
         WHERE c.id = $2 AND c.user_id = $5 AND d.user_id = $5
           AND d.is_active = TRUE AND d.status = 'ready'`,
        [
          assistantMessage.id,
          citation.chunkId,
          index + 1,
          citation.score,
          exchange.userId,
        ]
      );
      if (citationResult.rowCount !== 1) {
        throw new Error("Citation chunk is no longer available");
      }
    }

    return {
      conversationId,
      conversationCreatedAt,
      userMessage: {
        id: userMessage.id,
        createdAt: userMessage.created_at,
      },
      assistantMessage: {
        id: assistantMessage.id,
        createdAt: assistantMessage.created_at,
      },
    };
  });
}
