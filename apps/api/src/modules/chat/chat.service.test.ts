import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "../../utils/AppError";
import { NO_ANSWER_MESSAGE } from "../../config/constants";
import type { RetrievedChunk } from "../../rag/retrieve";
import { askQuestion, getConversation } from "./chat.service";
import type {
  ConversationCitationRow,
  ConversationMessageRow,
  SavedExchange,
} from "./chat.repository";

const savedExchange: SavedExchange = {
  conversationId: "conversation-id",
  conversationCreatedAt: new Date("2026-01-01T00:00:00.000Z"),
  userMessage: {
    id: "user-message-id",
    createdAt: new Date("2026-01-01T00:00:01.000Z"),
  },
  assistantMessage: {
    id: "assistant-message-id",
    createdAt: new Date("2026-01-01T00:00:02.000Z"),
  },
};

const retrievedChunk: RetrievedChunk = {
  chunkId: "chunk-id",
  documentId: "document-id",
  filename: "document.txt",
  content: "Source text",
  chunkType: "text",
  pageStart: 1,
  pageEnd: 1,
  vectorScore: 0.8,
  fusedScore: 0.02,
};

test("empty retrieval saves the no-answer and skips model generation", async () => {
  let modelCalled = false;
  let savedAnswer = "";
  let savedCitations: Array<{ chunkId: string; score: number }> = [];
  const result = await askQuestion(
    "user-id",
    { question: "Question" },
    {
      embedQuery: async () => [0.1],
      retrieveChunks: async () => [],
      generateAnswer: async () => {
        modelCalled = true;
        return { answerable: true, answer: "Unexpected", usedSources: [1] };
      },
      saveExchange: async (exchange) => {
        savedAnswer = exchange.answer;
        savedCitations = exchange.citations;
        return savedExchange;
      },
    }
  );

  assert.equal(modelCalled, false);
  assert.equal(savedAnswer, NO_ANSWER_MESSAGE);
  assert.deepEqual(savedCitations, []);
  assert.equal(result.message.content, NO_ANSWER_MESSAGE);
  assert.equal(result.message.answered, false);
  assert.deepEqual(result.message.citations, []);
});

test("an unanswerable model response is returned without citations", async () => {
  const result = await askQuestion(
    "user-id",
    { question: "Question" },
    {
      embedQuery: async () => [0.1],
      retrieveChunks: async () => [retrievedChunk],
      generateAnswer: async () => ({
        answerable: false,
        answer: "Unsupported",
        usedSources: [1],
      }),
      saveExchange: async () => savedExchange,
    }
  );

  assert.equal(result.message.content, NO_ANSWER_MESSAGE);
  assert.equal(result.message.answered, false);
  assert.deepEqual(result.message.citations, []);
});

test("citations are selected from retrieved chunks in model source order", async () => {
  let savedCitations: Array<{ chunkId: string; score: number }> = [];
  const result = await askQuestion(
    "user-id",
    { question: "Question" },
    {
      embedQuery: async () => [0.1],
      retrieveChunks: async () => [retrievedChunk],
      generateAnswer: async () => ({
        answerable: true,
        answer: "Grounded answer",
        usedSources: [1],
      }),
      saveExchange: async (exchange) => {
        savedCitations = exchange.citations;
        return savedExchange;
      },
    }
  );

  assert.equal(result.message.answered, true);
  assert.equal(result.message.content, "Grounded answer");
  assert.deepEqual(result.message.citations, [
    {
      chunkId: retrievedChunk.chunkId,
      documentId: retrievedChunk.documentId,
      filename: retrievedChunk.filename,
      pageStart: retrievedChunk.pageStart,
      pageEnd: retrievedChunk.pageEnd,
      snippet: retrievedChunk.content,
      score: retrievedChunk.vectorScore,
    },
  ]);
  assert.deepEqual(savedCitations, [
    { chunkId: retrievedChunk.chunkId, score: retrievedChunk.vectorScore },
  ]);
});

test("a conversation owned by another user returns 404 before processing", async () => {
  let embeddingCalled = false;

  await assert.rejects(
    askQuestion(
      "user-id",
      {
        question: "Question",
        conversationId: "other-conversation-id",
      },
      {
        findConversationForUser: async () => null,
        embedQuery: async () => {
          embeddingCalled = true;
          return [0.1];
        },
      }
    ),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 404 &&
      error.message === "Conversation not found"
  );
  assert.equal(embeddingCalled, false);
});

test("getConversation returns 404 for a conversation not owned by the user", async () => {
  await assert.rejects(
    getConversation("user-id", "foreign-id", {
      findConversationForUser: async () => null,
    }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 404 &&
      error.message === "Conversation not found"
  );
});

test("getConversation groups citations by message and orders them by rank", async () => {
  const createdAt = new Date("2026-01-01T00:00:00.000Z");
  const messages: ConversationMessageRow[] = [
    {
      id: "user-message",
      role: "user",
      content: "Question",
      answered: null,
      created_at: createdAt,
    },
    {
      id: "assistant-message",
      role: "assistant",
      content: "Answer",
      answered: true,
      created_at: new Date("2026-01-01T00:00:01.000Z"),
    },
  ];
  const citations: ConversationCitationRow[] = [
    {
      message_id: "assistant-message",
      rank: 2,
      score: 0.7,
      chunk_id: "chunk-2",
      document_id: "document-2",
      filename: "second.txt",
      page_start: 2,
      page_end: 2,
      snippet: "Second",
    },
    {
      message_id: "assistant-message",
      rank: 1,
      score: 0.9,
      chunk_id: "chunk-1",
      document_id: "document-1",
      filename: "first.txt",
      page_start: 1,
      page_end: 1,
      snippet: "First",
    },
  ];
  const result = await getConversation("user-id", "conversation-id", {
    findConversationForUser: async () => ({
      id: "conversation-id",
      title: "Question",
      created_at: createdAt,
    }),
    findConversationMessages: async () => messages,
    findCitationsForMessages: async (messageIds, userId) => {
      assert.deepEqual(messageIds, ["user-message", "assistant-message"]);
      assert.equal(userId, "user-id");
      return citations;
    },
  });

  assert.deepEqual(
    result.messages.map(({ role, answered, citations: messageCitations }) => ({
      role,
      answered,
      citations: messageCitations,
    })),
    [
      { role: "user", answered: null, citations: [] },
      {
        role: "assistant",
        answered: true,
        citations: [
          {
            chunkId: "chunk-1",
            documentId: "document-1",
            filename: "first.txt",
            pageStart: 1,
            pageEnd: 1,
            snippet: "First",
            score: 0.9,
          },
          {
            chunkId: "chunk-2",
            documentId: "document-2",
            filename: "second.txt",
            pageStart: 2,
            pageEnd: 2,
            snippet: "Second",
            score: 0.7,
          },
        ],
      },
    ]
  );
});
