import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MAX_RETRIES,
  GEMINI_REQUEST_TIMEOUT_MS,
} from "../config/constants";
import { env } from "../config/env";

let client: GoogleGenAI | undefined;

export function getGeminiClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error("Gemini API is not configured");
  }

  client ??= new GoogleGenAI({
    apiKey: env.GEMINI_API_KEY,
    httpOptions: {
      timeout: GEMINI_REQUEST_TIMEOUT_MS,
      retryOptions: { attempts: GEMINI_MAX_RETRIES + 1 },
    },
  });
  return client;
}

export function logGeminiProviderError(error: unknown): void {
  const statusCode =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : undefined;
  const errorType =
    typeof error === "object" &&
    error !== null &&
    "constructor" in error &&
    typeof error.constructor === "function"
      ? error.constructor.name
      : typeof error;

  console.error("Gemini API request failed", { statusCode, errorType });
}
