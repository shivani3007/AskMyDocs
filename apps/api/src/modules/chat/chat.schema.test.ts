import assert from "node:assert/strict";
import test from "node:test";
import {
  chatBodySchema,
  conversationIdParamSchema,
  conversationsListQuerySchema,
} from "./chat.schema";

test("chat body trims questions and accepts optional conversation ids", () => {
  assert.deepEqual(
    chatBodySchema.parse({
      question: "  What is in my file?  ",
      conversationId: "7b0d17b6-10d7-4e31-b50d-d2b343232ebf",
    }),
    {
      question: "What is in my file?",
      conversationId: "7b0d17b6-10d7-4e31-b50d-d2b343232ebf",
    }
  );
});

test("chat body rejects blank questions and invalid conversation ids", () => {
  assert.throws(() => chatBodySchema.parse({ question: " " }));
  assert.throws(() =>
    chatBodySchema.parse({
      question: "Question",
      conversationId: "not-a-uuid",
    })
  );
});

test("conversation list query applies defaults and rejects invalid limits", () => {
  assert.deepEqual(conversationsListQuerySchema.parse({}), {
    limit: 30,
    offset: 0,
  });
  assert.deepEqual(
    conversationsListQuerySchema.parse({ limit: "5", offset: "2" }),
    { limit: 5, offset: 2 }
  );
  assert.throws(() =>
    conversationsListQuerySchema.parse({ limit: "101", offset: "0" })
  );
  assert.throws(() =>
    conversationsListQuerySchema.parse({ limit: "1", offset: "-1" })
  );
});

test("conversation id params use the requested validation message", () => {
  assert.throws(
    () => conversationIdParamSchema.parse({ id: "invalid" }),
    (error: unknown) =>
      error instanceof Error && error.message.includes("Invalid conversation id")
  );
});
