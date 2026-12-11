import assert from "node:assert/strict";
import test from "node:test";
import { INGESTION_CONCURRENCY } from "../../config/constants";
import { IngestionQueue } from "./ingestion.queue";

test("ingestion queue respects its concurrency limit", async () => {
  let active = 0;
  let maximumActive = 0;
  const queue = new IngestionQueue(async () => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise<void>((resolve) => setImmediate(resolve));
    active -= 1;
  });

  for (let index = 0; index < INGESTION_CONCURRENCY * 3; index += 1) {
    queue.enqueue(String(index));
  }
  assert.equal(await queue.waitForIdle(), true);
  assert.equal(maximumActive, INGESTION_CONCURRENCY);
});

test("a failed ingestion job does not prevent later jobs", async () => {
  const completed: string[] = [];
  const queue = new IngestionQueue(async (documentId) => {
    if (documentId === "failing-document") {
      throw new Error("test failure");
    }
    completed.push(documentId);
  });

  queue.enqueue("failing-document");
  queue.enqueue("later-document");

  assert.equal(await queue.waitForIdle(), true);
  assert.deepEqual(completed, ["later-document"]);
});
