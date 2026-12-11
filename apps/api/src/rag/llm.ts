import { Type } from "@google/genai";
import type { Schema } from "@google/genai";
import { AppError } from "../utils/AppError";
import {
  HTTP_STATUS,
  LLM_REQUEST_TIMEOUT_MS,
  LLM_TEMPERATURE,
} from "../config/constants";
import { env } from "../config/env";
import { getGeminiClient, logGeminiProviderError } from "./gemini.client";
import { getPromptExcerptCount } from "./prompt";
import type { GeminiPrompt } from "./prompt";

export interface ModelAnswer {
  answerable: boolean;
  answer: string;
  usedSources: number[];
}

interface AnswerClient {
  models: {
    generateContent(params: {
      model: string;
      contents: GeminiPrompt["contents"];
      config: {
        systemInstruction: string;
        temperature: number;
        responseMimeType: string;
        responseSchema: Schema;
        httpOptions: { timeout: number };
      };
    }): Promise<{ text?: string | null }>;
  };
}

interface AnswerGeneratorOptions {
  apiKey: string | undefined;
  clientFactory?: (apiKey: string) => AnswerClient;
}

const SERVICE_UNAVAILABLE_MESSAGE =
  "The answer service is temporarily unavailable, please try again";

const ANSWER_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    answerable: { type: Type.BOOLEAN },
    answer: { type: Type.STRING },
    used_sources: {
      type: Type.ARRAY,
      items: { type: Type.INTEGER },
    },
  },
  required: ["answerable", "answer", "used_sources"],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseModelAnswer(
  raw: string | null | undefined,
  excerptCount: number
): ModelAnswer {
  try {
    const parsed: unknown = JSON.parse(raw ?? "");
    if (
      !isRecord(parsed) ||
      typeof parsed.answerable !== "boolean" ||
      typeof parsed.answer !== "string" ||
      !Array.isArray(parsed.used_sources)
    ) {
      return { answerable: false, answer: "", usedSources: [] };
    }

    if (!parsed.answerable) {
      return { answerable: false, answer: parsed.answer, usedSources: [] };
    }

    const usedSources = [
      ...new Set(
        parsed.used_sources.filter(
          (source): source is number =>
            Number.isInteger(source) && source >= 1 && source <= excerptCount
        )
      ),
    ];
    if (usedSources.length === 0 || !parsed.answer.trim()) {
      return { answerable: false, answer: parsed.answer, usedSources: [] };
    }

    return { answerable: true, answer: parsed.answer, usedSources };
  } catch {
    return { answerable: false, answer: "", usedSources: [] };
  }
}

export function createAnswerGenerator(options: AnswerGeneratorOptions) {
  let client: AnswerClient | undefined;

  return async function generateAnswer(
    prompt: GeminiPrompt
  ): Promise<ModelAnswer> {
    if (!options.apiKey) {
      throw new AppError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        SERVICE_UNAVAILABLE_MESSAGE
      );
    }

    try {
      client ??=
        options.clientFactory?.(options.apiKey) ??
        getGeminiClient();
      const response = await client.models.generateContent({
        model: env.GEMINI_CHAT_MODEL,
        contents: prompt.contents,
        config: {
          systemInstruction: prompt.systemInstruction,
          temperature: LLM_TEMPERATURE,
          responseMimeType: "application/json",
          responseSchema: ANSWER_RESPONSE_SCHEMA,
          httpOptions: { timeout: LLM_REQUEST_TIMEOUT_MS },
        },
      });
      return parseModelAnswer(response.text, getPromptExcerptCount(prompt));
    } catch (error) {
      logGeminiProviderError(error);
      throw new AppError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        SERVICE_UNAVAILABLE_MESSAGE
      );
    }
  };
}

export const generateAnswer = createAnswerGenerator({
  apiKey: env.GEMINI_API_KEY,
  clientFactory: () => getGeminiClient(),
});
