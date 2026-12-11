import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { AppError } from "../utils/AppError";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const TEST_VECTOR_DIMENSIONS = 1536;

test(
  "two users cannot access each other's chats, documents, chunks, or citations",
  { skip: !testDatabaseUrl && "Set TEST_DATABASE_URL to run database isolation coverage" },
  async () => {
    if (!testDatabaseUrl) {
      return;
    }

    process.env.DATABASE_URL = testDatabaseUrl;
    const [{ pool }, chatRepository, chatService, documentRepository, retrieval] =
      await Promise.all([
        import("../db/pool.js"),
        import("./chat/chat.repository.js"),
        import("./chat/chat.service.js"),
        import("./documents/documents.repository.js"),
        import("../rag/retrieve.js"),
      ]);

    const userAId = randomUUID();
    const userBId = randomUUID();
    const documentAId = randomUUID();
    const chunkAId = randomUUID();
    const misattributedChunkId = randomUUID();
    const conversationAId = randomUUID();
    const conversationBId = randomUUID();
    const userMessageAId = randomUUID();
    const assistantMessageAId = randomUUID();
    const embedding = Array.from({ length: TEST_VECTOR_DIMENSIONS }, (_, i) =>
      i === 0 ? 1 : 0
    );
    const vector = `[${embedding.join(",")}]`;

    try {
      await pool.query(
        `INSERT INTO users (id, email, password_hash)
         VALUES ($1, $2, $3), ($4, $5, $6)`,
        [
          userAId,
          `privacy-a-${userAId}@example.test`,
          "unused-test-hash",
          userBId,
          `privacy-b-${userBId}@example.test`,
          "unused-test-hash",
        ]
      );
      await pool.query(
        `INSERT INTO documents (
           id, user_id, filename, mime_type, size_bytes, storage_key,
           content_hash, version, is_active, status
         ) VALUES ($1, $2, 'private-a.txt', 'text/plain', 10, $3, $4, 1, TRUE, 'ready')`,
        [documentAId, userAId, `${userAId}/${documentAId}.txt`, userAId]
      );
      await pool.query(
        `INSERT INTO chunks (
           id, document_id, user_id, chunk_index, content, chunk_type,
           page_start, page_end, token_count, embedding
         ) VALUES
           ($1, $2, $3, 0, 'alpha private marker', 'text', 1, 1, 3, $4::vector),
           ($5, $2, $6, 1, 'foreign leak marker', 'text', 1, 1, 3, $4::vector)`,
        [
          chunkAId,
          documentAId,
          userAId,
          vector,
          misattributedChunkId,
          userBId,
        ]
      );
      await pool.query(
        `INSERT INTO conversations (id, user_id, title)
         VALUES ($1, $2, 'A private chat'), ($3, $4, 'B private chat')`,
        [conversationAId, userAId, conversationBId, userBId]
      );
      await pool.query(
        `INSERT INTO messages (id, conversation_id, role, content, answered)
         VALUES
           ($1, $2, 'user', 'A question', NULL),
           ($3, $2, 'assistant', 'A private answer', TRUE)`,
        [userMessageAId, conversationAId, assistantMessageAId]
      );
      await pool.query(
        `INSERT INTO message_citations (message_id, chunk_id, rank, score)
         VALUES ($1, $2, 1, 0.9)`,
        [assistantMessageAId, chunkAId]
      );

      const userBConversations = await chatRepository.listConversations(
        userBId,
        50,
        0
      );
      assert.deepEqual(
        userBConversations.map(({ id }) => id),
        [conversationBId]
      );
      assert.equal(await chatRepository.countConversations(userBId), 1);
      assert.equal(
        await chatRepository.findConversationForUser(conversationAId, userBId),
        null
      );
      assert.deepEqual(
        await chatRepository.findConversationMessages(conversationAId, userBId),
        []
      );
      assert.deepEqual(
        await chatRepository.findCitationsForMessages(
          [assistantMessageAId],
          userBId
        ),
        []
      );
      await assert.rejects(
        chatService.getConversation(userBId, conversationAId),
        (error: unknown) =>
          error instanceof AppError && error.statusCode === 404
      );
      assert.equal(
        await chatRepository.deleteConversation(conversationAId, userBId),
        false
      );
      assert.ok(
        await chatRepository.findConversationForUser(conversationAId, userAId)
      );

      await assert.rejects(
        chatRepository.saveExchange({
          userId: userBId,
          conversationId: conversationBId,
          title: "B question",
          question: "B question",
          answer: "B answer",
          answered: true,
          citations: [{ chunkId: chunkAId, score: 0.9 }],
        }),
        /Citation chunk is no longer available/
      );

      const userADocuments = await documentRepository.listActiveForUser(
        userAId,
        50,
        0
      );
      assert.equal(userADocuments[0]?.chunk_count, 1);
      assert.deepEqual(
        await documentRepository.listActiveForUser(userBId, 50, 0),
        []
      );
      assert.equal(
        await documentRepository.findByIdForUser(documentAId, userBId),
        null
      );
      assert.equal(
        await documentRepository.deleteAllVersions(documentAId, userBId),
        null
      );
      assert.ok(
        await documentRepository.findByIdForUser(documentAId, userAId)
      );

      const userAChunks = await retrieval.retrieveChunks(
        userAId,
        "alpha private marker",
        embedding
      );
      assert.ok(userAChunks.some(({ chunkId }) => chunkId === chunkAId));
      assert.deepEqual(
        await retrieval.retrieveChunks(userBId, "foreign leak marker", embedding),
        []
      );
    } finally {
      try {
        await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [
          [userAId, userBId],
        ]);
      } finally {
        await pool.end();
      }
    }
  }
);
