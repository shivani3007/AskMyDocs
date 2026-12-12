import { query, withTransaction } from "../../db/pool";
import {
  CITATION_SNIPPET_CHARS,
  CONVERSATION_MESSAGES_MAX,
  CONVERSATION_TITLE_MAX_LENGTH,
  HTTP_STATUS,
} from "../../config/constants";
import { AppError } from "../../utils/AppError";

export interface ConversationRow {
  id: string;
  title: string | null;
  created_at: Date;
}

export interface RecentMessageRow {
  id: string;
  role: "user" | "assistant";
  content: string;
  answered: boolean | null;
  created_at: Date;
}

export interface ConversationMessageRow extends RecentMessageRow {
  answered: boolean | null;
}

export interface ConversationListItem {
  id: string;
  title: string | null;
  createdAt: Date;
  lastMessageAt: Date;
  messageCount: number;
}

export interface ConversationCitationRow {
  message_id: string;
  rank: number;
  score: number | null;
  chunk_id: string;
  document_id: string;
  filename: string;
  page_start: number | null;
  page_end: number | null;
  snippet: string;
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

interface ConversationListRow {
  id: string;
  title: string | null;
  created_at: Date;
  last_message_at: Date;
  message_count: number;
}

interface TimestampedMessage {
  id: string;
  role: "user" | "assistant";
  created_at: Date;
}

export function orderMessagesOldestFirst<T extends TimestampedMessage>(
  messages: readonly T[]
): T[] {
  return [...messages].sort(
    (left, right) =>
      left.created_at.getTime() - right.created_at.getTime() ||
      Number(left.role === "assistant") -
        Number(right.role === "assistant") ||
      (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  );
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
    `SELECT recent.id, recent.role, recent.content, recent.answered,
            recent.created_at
     FROM (
       SELECT m.id, m.role, m.content, m.answered, m.created_at
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.conversation_id = $1 AND c.user_id = $2
       ORDER BY m.created_at DESC, (m.role = 'assistant') DESC, m.id DESC
       LIMIT $3
     ) AS recent
     ORDER BY recent.created_at ASC,
              (recent.role = 'assistant') ASC, recent.id ASC`,
    [conversationId, userId, limit]
  );
  return orderMessagesOldestFirst(result.rows);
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
      `INSERT INTO messages (
         conversation_id, role, content, answered, created_at
       )
       SELECT c.id, 'user', $3, NULL, clock_timestamp()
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
      `INSERT INTO messages (
         conversation_id, role, content, answered, created_at
       )
       SELECT c.id, 'assistant', $3, $4, clock_timestamp()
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

export async function listConversations(
  userId: string,
  limit: number,
  offset: number
): Promise<ConversationListItem[]> {
  const result = await query<ConversationListRow>(
    `SELECT c.id, c.title, c.created_at,
            COALESCE(MAX(m.created_at), c.created_at) AS last_message_at,
            COUNT(m.id)::int AS message_count
     FROM conversations c
     LEFT JOIN messages m ON m.conversation_id = c.id
     WHERE c.user_id = $1
     GROUP BY c.id
     ORDER BY last_message_at DESC, c.id DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at,
    messageCount: row.message_count,
  }));
}

export async function countConversations(userId: string): Promise<number> {
  const result = await query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM conversations
     WHERE user_id = $1`,
    [userId]
  );
  return result.rows[0]?.total ?? 0;
}

export async function findConversationMessages(
  conversationId: string,
  userId: string
): Promise<ConversationMessageRow[]> {
  const result = await query<ConversationMessageRow>(
    `SELECT recent.id, recent.role, recent.content, recent.answered,
            recent.created_at
     FROM (
       SELECT m.id, m.role, m.content, m.answered, m.created_at
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.conversation_id = $1 AND c.user_id = $2
       ORDER BY m.created_at DESC, (m.role = 'assistant') DESC, m.id DESC
       LIMIT $3
     ) AS recent
     ORDER BY recent.created_at ASC,
              (recent.role = 'assistant') ASC, recent.id ASC`,
    [conversationId, userId, CONVERSATION_MESSAGES_MAX]
  );
  return orderMessagesOldestFirst(result.rows);
}

export async function findCitationsForMessages(
  messageIds: string[],
  userId: string
): Promise<ConversationCitationRow[]> {
  if (messageIds.length === 0) {
    return [];
  }

  const result = await query<ConversationCitationRow>(
    `SELECT mc.message_id, mc.rank, mc.score, c.id AS chunk_id,
            d.id AS document_id, d.filename, c.page_start, c.page_end,
            left(c.content, $3) AS snippet
     FROM message_citations mc
     JOIN messages m ON m.id = mc.message_id
     JOIN conversations conv ON conv.id = m.conversation_id
     JOIN chunks c ON c.id = mc.chunk_id
     JOIN documents d ON d.id = c.document_id
     WHERE mc.message_id = ANY($1::uuid[]) AND conv.user_id = $2
       AND c.user_id = $2 AND d.user_id = $2
     ORDER BY mc.message_id, mc.rank`,
    [messageIds, userId, CITATION_SNIPPET_CHARS]
  );
  return result.rows;
}

export async function deleteConversation(
  conversationId: string,
  userId: string
): Promise<boolean> {
  const result = await query(
    `DELETE FROM conversations
     WHERE id = $1 AND user_id = $2`,
    [conversationId, userId]
  );
  return result.rowCount !== null && result.rowCount > 0;
}
