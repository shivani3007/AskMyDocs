import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "../../utils/AppError";
import { NO_ANSWER_MESSAGE } from "../../config/constants";
import type { RetrievedChunk } from "../../rag/retrieve";
import { askQuestion } from "./chat.service";
import type { SavedExchange } from "./chat.repository";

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
