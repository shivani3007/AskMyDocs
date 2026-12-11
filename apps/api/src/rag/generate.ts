import { env } from "../config/env";
import { getGeminiClient, logGeminiProviderError } from "./gemini.client";

interface GenerationResponse {
  text?: string | null;
}

interface GenerationClient {
  models: {
    generateContent(params: {
      model: string;
      contents: string;
    }): Promise<GenerationResponse>;
  };
}

interface GeneratorOptions {
  apiKey: string | undefined;
  clientFactory?: (apiKey: string) => GenerationClient;
}

const NOT_CONFIGURED_MESSAGE = "Text generation service is not configured";
const UNAVAILABLE_MESSAGE =
  "Text generation service is temporarily unavailable, please try again";
const EMPTY_RESPONSE_MESSAGE = "Text generation service returned no response";

export function createTextGenerator(options: GeneratorOptions) {
  let client: GenerationClient | undefined;

  return async function generateText(prompt: string): Promise<string> {
    if (!options.apiKey) {
      throw new Error(NOT_CONFIGURED_MESSAGE);
    }

    try {
      client ??=
        options.clientFactory?.(options.apiKey) ??
        getGeminiClient();
      const response = await client.models.generateContent({
        model: env.GEMINI_CHAT_MODEL,
        contents: prompt,
      });

      if (typeof response.text !== "string" || response.text.length === 0) {
        throw new Error(EMPTY_RESPONSE_MESSAGE);
      }
      return response.text;
    } catch (error) {
      logGeminiProviderError(error);
      throw new Error(UNAVAILABLE_MESSAGE);
    }
  };
}

export const generateText = createTextGenerator({
  apiKey: env.GEMINI_API_KEY,
  clientFactory: () => getGeminiClient(),
});
