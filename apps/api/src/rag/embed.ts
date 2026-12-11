import {
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
} from "../config/constants";
import { env } from "../config/env";
import { IngestionError } from "./errors";
import { getGeminiClient, logGeminiProviderError } from "./gemini.client";

export type EmbeddingTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

interface EmbeddingResponse {
  embeddings?: Array<{ values?: number[] }> | null;
}

interface EmbeddingClient {
  models: {
    embedContent(params: {
      model: string;
      contents: string[];
      config: {
        outputDimensionality: number;
        taskType: string;
      };
    }): Promise<EmbeddingResponse>;
  };
}

interface EmbedderOptions {
  apiKey: string | undefined;
  clientFactory?: (apiKey: string) => EmbeddingClient;
}

const UNAVAILABLE_MESSAGE =
  "Embedding service is temporarily unavailable, please try again";
const UNEXPECTED_DATA_MESSAGE = "Embedding service returned unexpected data";

export function createEmbedder(options: EmbedderOptions) {
  let client: EmbeddingClient | undefined;

  return async function embedTexts(
    texts: string[],
    taskType: EmbeddingTaskType = "RETRIEVAL_DOCUMENT"
  ): Promise<number[][]> {
    if (!options.apiKey) {
      throw new IngestionError("Embedding service is not configured");
    }
    if (texts.length === 0) {
      return [];
    }

    try {
      client ??=
        options.clientFactory?.(options.apiKey) ??
        getGeminiClient();

      const vectors: number[][] = [];
      for (let offset = 0; offset < texts.length; offset += EMBEDDING_BATCH_SIZE) {
        const batch = texts.slice(offset, offset + EMBEDDING_BATCH_SIZE);
        const response = await client.models.embedContent({
          model: env.GEMINI_EMBEDDING_MODEL,
          contents: batch,
          config: {
            outputDimensionality: EMBEDDING_DIMENSIONS,
            taskType,
          },
        });

        const embeddings = response.embeddings;
        if (
          !Array.isArray(embeddings) ||
          embeddings.length !== batch.length ||
          embeddings.some(
            (embedding) =>
              !Array.isArray(embedding.values) ||
              embedding.values.length !== EMBEDDING_DIMENSIONS
          )
        ) {
          throw new IngestionError(UNEXPECTED_DATA_MESSAGE);
        }

        const batchVectors: number[][] = [];
        for (const embedding of embeddings) {
          if (
            !Array.isArray(embedding.values) ||
            embedding.values.length !== EMBEDDING_DIMENSIONS
          ) {
            throw new IngestionError(UNEXPECTED_DATA_MESSAGE);
          }
          batchVectors.push(embedding.values);
        }
        vectors.push(...batchVectors);
      }

      if (vectors.length !== texts.length) {
        throw new IngestionError(UNEXPECTED_DATA_MESSAGE);
      }
      return vectors;
    } catch (error) {
      if (error instanceof IngestionError) {
        throw error;
      }

      logGeminiProviderError(error);
      throw new IngestionError(UNAVAILABLE_MESSAGE);
    }
  };
}

export const embedTexts = createEmbedder({
  apiKey: env.GEMINI_API_KEY,
  clientFactory: () => getGeminiClient(),
});

export async function embedQuery(text: string): Promise<number[]> {
  const [embedding] = await embedTexts([text], "RETRIEVAL_QUERY");
  if (!embedding) {
    throw new IngestionError("Embedding service returned unexpected data");
  }
  return embedding;
}
