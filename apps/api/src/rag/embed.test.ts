import assert from "node:assert/strict";
import test from "node:test";
import {
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
} from "../config/constants";
import { IngestionError } from "./errors";
import { createEmbedder } from "./embed";

const EMBEDDING_TEST_INPUT_COUNT = 150;
const TEST_API_KEY = "test-api-key-that-must-not-be-logged";

function fakeClient(
  create: (
    input: string[],
    taskType: string
  ) => Promise<{
    embeddings: Array<{ values: number[] }>;
  }>
) {
  return {
    models: {
      embedContent: async ({
        contents,
        config,
      }: {
        model: string;
        contents: string[];
        config: { taskType: string };
      }) => create(contents, config.taskType),
    },
  };
}

test("embedding batches preserve input order", async () => {
  const receivedBatchSizes: number[] = [];
  const taskTypes: string[] = [];
  const embedTexts = createEmbedder({
    apiKey: TEST_API_KEY,
    clientFactory: () =>
      fakeClient(async (input, taskType) => {
        receivedBatchSizes.push(input.length);
        taskTypes.push(taskType);
        return {
          embeddings: input.map((text) => ({
            values: Array(EMBEDDING_DIMENSIONS).fill(Number(text)),
          })),
        };
      }),
  });
  const inputs = Array.from(
    { length: EMBEDDING_TEST_INPUT_COUNT },
    (_, index) => String(index)
  );

  const vectors = await embedTexts(inputs);

  assert.deepEqual(
    receivedBatchSizes,
    Array.from(
      { length: Math.ceil(EMBEDDING_TEST_INPUT_COUNT / EMBEDDING_BATCH_SIZE) },
      (_, index) =>
        index ===
        Math.ceil(EMBEDDING_TEST_INPUT_COUNT / EMBEDDING_BATCH_SIZE) - 1
          ? EMBEDDING_TEST_INPUT_COUNT % EMBEDDING_BATCH_SIZE ||
            EMBEDDING_BATCH_SIZE
          : EMBEDDING_BATCH_SIZE
    )
  );
  assert.deepEqual(
    vectors.map((vector) => vector[0]),
    inputs.map(Number)
  );
  assert.deepEqual(taskTypes, Array(receivedBatchSizes.length).fill("RETRIEVAL_DOCUMENT"));
});

test("embedding task type can be selected for query text", async () => {
  let taskType = "";
  const embedTexts = createEmbedder({
    apiKey: TEST_API_KEY,
    clientFactory: () =>
      fakeClient(async (_input, receivedTaskType) => {
        taskType = receivedTaskType;
        return {
          embeddings: [{ values: Array(EMBEDDING_DIMENSIONS).fill(0) }],
        };
      }),
  });

  await embedTexts(["question"], "RETRIEVAL_QUERY");
  assert.equal(taskType, "RETRIEVAL_QUERY");
});

test("unexpected embedding count is rejected", async () => {
  const embedTexts = createEmbedder({
    apiKey: TEST_API_KEY,
    clientFactory: () =>
      fakeClient(async () => ({
        embeddings: [
          { values: Array(EMBEDDING_DIMENSIONS).fill(0) },
        ],
      })),
  });

  await assert.rejects(embedTexts(["first", "second"]), {
    name: "IngestionError",
    message: "Embedding service returned unexpected data",
  });
});

test("unexpected embedding dimension is rejected", async () => {
  const embedTexts = createEmbedder({
    apiKey: TEST_API_KEY,
    clientFactory: () =>
      fakeClient(async () => ({
        embeddings: [{ values: [0] }],
      })),
  });

  await assert.rejects(embedTexts(["text"]), IngestionError);
});

test("missing API key raises a configuration error", async () => {
  const embedTexts = createEmbedder({ apiKey: undefined });

  await assert.rejects(embedTexts(["text"]), {
    name: "IngestionError",
    message: "Embedding service is not configured",
  });
});

test("provider errors produce a generic safe ingestion error", async () => {
  const input = "private document text";
  const embedTexts = createEmbedder({
    apiKey: TEST_API_KEY,
    clientFactory: () =>
      fakeClient(async () => {
        throw new Error(`${input} ${TEST_API_KEY}`);
      }),
  });

  await assert.rejects(
    embedTexts([input]),
    (error: unknown) =>
      error instanceof IngestionError &&
      error.message ===
        "Embedding service is temporarily unavailable, please try again" &&
      !error.message.includes(input) &&
      !error.message.includes(TEST_API_KEY)
  );
});
