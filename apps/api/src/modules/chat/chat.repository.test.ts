import assert from "node:assert/strict";
import test from "node:test";
import { orderMessagesOldestFirst } from "./chat.repository";

test("equal-timestamp user messages sort before assistant messages", () => {
  const timestamp = new Date("2026-01-01T00:00:00.000Z");
  const messages = [
    { id: "b", role: "assistant" as const, created_at: timestamp },
    { id: "a", role: "user" as const, created_at: timestamp },
  ];

  assert.deepEqual(
    orderMessagesOldestFirst(messages).map(({ role }) => role),
    ["user", "assistant"]
  );
});
