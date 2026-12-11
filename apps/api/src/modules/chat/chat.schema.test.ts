import assert from "node:assert/strict";
import test from "node:test";
import { chatBodySchema } from "./chat.schema";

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
