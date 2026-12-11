import assert from "node:assert/strict";
import test from "node:test";
import {
  HTTP_STATUS,
  LLM_REQUEST_TIMEOUT_MS,
  LLM_TEMPERATURE,
} from "../config/constants";
import { AppError } from "../utils/AppError";
import { createAnswerGenerator, parseModelAnswer } from "./llm";
import { buildPrompt } from "./prompt";
import type { RetrievedChunk } from "./retrieve";

test("malformed model JSON is not answerable", () => {
  assert.deepEqual(parseModelAnswer("{", 2), {
    answerable: false,
    answer: "",
    usedSources: [],
  });
  assert.equal(
    parseModelAnswer(
      JSON.stringify({
        answerable: "yes",
        answer: "Answer",
        used_sources: [1],
      }),
      1
    ).answerable,
    false
  );
});

test("model source indexes are range-checked and de-duplicated", () => {
  assert.deepEqual(
    parseModelAnswer(
      JSON.stringify({
        answerable: true,
        answer: "Answer",
        used_sources: [0, 1, 1, 3, "2"],
      }),
      2
    ),
    { answerable: true, answer: "Answer", usedSources: [1] }
  );
});

test("an answerable response without valid sources is rejected", () => {
  assert.deepEqual(
    parseModelAnswer(
      JSON.stringify({
        answerable: true,
        answer: "Unsupported answer",
        used_sources: [4],
      }),
      2
    ),
    {
      answerable: false,
      answer: "Unsupported answer",
      usedSources: [],
    }
  );
});

test("an unanswerable response has no sources", () => {
  assert.deepEqual(
    parseModelAnswer(
      JSON.stringify({
        answerable: false,
        answer: "Do not use this",
        used_sources: [1],
      }),
      1
    ),
    { answerable: false, answer: "Do not use this", usedSources: [] }
  );
});

test("answer generator requests structured JSON using the injected client", async () => {
  let receivedModel = "";
  let receivedConfig:
    | {
        responseMimeType: string;
        temperature: number;
        httpOptions: { timeout: number };
      }
    | undefined;
  const generateAnswer = createAnswerGenerator({
    apiKey: "test-key",
    clientFactory: () => ({
      models: {
        generateContent: async ({ model, config }) => {
          receivedModel = model;
          receivedConfig = config;
          return {
            text: JSON.stringify({
              answerable: true,
              answer: "Answer",
              used_sources: [1],
            }),
          };
        },
      },
    }),
  });
  const chunk: RetrievedChunk = {
    chunkId: "chunk-id",
    documentId: "document-id",
    filename: "file.txt",
    content: "Answer source",
    chunkType: "text",
    pageStart: null,
    pageEnd: null,
    vectorScore: 0.7,
    fusedScore: 0.02,
  };
  const prompt = buildPrompt(
    { question: "Question", chunks: [chunk], history: [] },
    "fixed-token"
  );

  const answer = await generateAnswer(prompt);

  assert.equal(answer.answerable, true);
  assert.deepEqual(answer.usedSources, [1]);
  assert.ok(receivedModel.length > 0);
  assert.equal(receivedConfig?.responseMimeType, "application/json");
  assert.equal(receivedConfig?.temperature, LLM_TEMPERATURE);
  assert.equal(receivedConfig?.httpOptions.timeout, LLM_REQUEST_TIMEOUT_MS);
});

test("provider failures return a safe 503 and do not log prompt or key", async () => {
  const privateQuestion = "private question text";
  const privateKey = "test-api-key-must-not-be-logged";
  const logArguments: unknown[][] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    logArguments.push(args);
  };
  const generateAnswer = createAnswerGenerator({
    apiKey: privateKey,
    clientFactory: () => ({
      models: {
        generateContent: async () => {
          throw new Error(`${privateQuestion} ${privateKey}`);
        },
      },
    }),
  });
  const prompt = buildPrompt(
    { question: privateQuestion, chunks: [], history: [] },
    "fixed-token"
  );

  try {
    await assert.rejects(
      generateAnswer(prompt),
      (error: unknown) =>
        error instanceof AppError &&
        error.statusCode === HTTP_STATUS.SERVICE_UNAVAILABLE &&
        error.message ===
          "The answer service is temporarily unavailable, please try again"
    );
  } finally {
    console.error = originalError;
  }

  const logged = JSON.stringify(logArguments);
  assert.equal(logArguments.length, 1);
  assert.equal(logged.includes(privateQuestion), false);
  assert.equal(logged.includes(privateKey), false);
});
