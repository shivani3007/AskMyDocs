import { AppError } from "../../utils/AppError";
import {
  CHAT_HISTORY_MESSAGES,
  CITATION_SNIPPET_CHARS,
  CONVERSATION_TITLE_MAX_LENGTH,
  HTTP_STATUS,
  NO_ANSWER_MESSAGE,
} from "../../config/constants";
import { IngestionError } from "../../rag/errors";
import { embedQuery } from "../../rag/embed";
import { generateAnswer, ModelAnswer } from "../../rag/llm";
import { buildPrompt } from "../../rag/prompt";
import { RetrievedChunk, retrieveChunks } from "../../rag/retrieve";
import {
  findConversationForUser,
  ConversationRow,
  getRecentMessages,
  RecentMessageRow,
  saveExchange,
  SavedExchange,
} from "./chat.repository";

export interface ChatCitation {
  chunkId: string;
  documentId: string;
  filename: string;
  pageStart: number | null;
  pageEnd: number | null;
  snippet: string;
  score: number;
}

export interface ChatResponse {
  conversationId: string;
  message: {
    id: string;
    role: "assistant";
    content: string;
    answered: boolean;
    createdAt: Date;
    citations: ChatCitation[];
  };
}

export interface AskQuestionInput {
  question: string;
  conversationId?: string;
}

interface ChatDependencies {
  findConversationForUser: (
    conversationId: string,
    userId: string
  ) => Promise<ConversationRow | null>;
  getRecentMessages: (
    conversationId: string,
    userId: string,
    limit: number
  ) => Promise<RecentMessageRow[]>;
  embedQuery: (question: string) => Promise<number[]>;
  retrieveChunks: (
    userId: string,
    question: string,
    embedding: number[]
  ) => Promise<RetrievedChunk[]>;
  buildPrompt: typeof buildPrompt;
  generateAnswer: (prompt: ReturnType<typeof buildPrompt>) => Promise<ModelAnswer>;
  saveExchange: (exchange: Parameters<typeof saveExchange>[0]) => Promise<SavedExchange>;
}

const defaultDependencies: ChatDependencies = {
  findConversationForUser,
  getRecentMessages,
  embedQuery,
  retrieveChunks,
  buildPrompt,
  generateAnswer,
  saveExchange,
};

function answerCitations(
  chunks: RetrievedChunk[],
  usedSources: number[]
): ChatCitation[] {
  const seen = new Set<number>();
  const citations: ChatCitation[] = [];

  for (const source of usedSources) {
    if (seen.has(source)) {
      continue;
    }
    seen.add(source);

    const chunk = chunks[source - 1];
    if (!chunk) {
      continue;
    }
    citations.push({
      chunkId: chunk.chunkId,
      documentId: chunk.documentId,
      filename: chunk.filename,
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
      snippet: chunk.content.slice(0, CITATION_SNIPPET_CHARS),
      score: chunk.vectorScore ?? chunk.fusedScore,
    });
  }
  return citations;
}

export async function askQuestion(
  userId: string,
  input: AskQuestionInput,
  overrides: Partial<ChatDependencies> = {}
): Promise<ChatResponse> {
  const dependencies = { ...defaultDependencies, ...overrides };
  let history: RecentMessageRow[] = [];

  if (input.conversationId) {
    const conversation = await dependencies.findConversationForUser(
      input.conversationId,
      userId
    );
    if (!conversation) {
      throw new AppError(HTTP_STATUS.NOT_FOUND, "Conversation not found");
    }
    history = await dependencies.getRecentMessages(
      input.conversationId,
      userId,
      CHAT_HISTORY_MESSAGES
    );
  }

  let queryEmbedding: number[];
  try {
    queryEmbedding = await dependencies.embedQuery(input.question);
  } catch (error) {
    if (error instanceof IngestionError) {
      throw new AppError(
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        "The answer service is temporarily unavailable, please try again"
      );
    }
    throw error;
  }

  const chunks = await dependencies.retrieveChunks(
    userId,
    input.question,
    queryEmbedding
  );
  let answer = NO_ANSWER_MESSAGE;
  let answered = false;
  let citations: ChatCitation[] = [];

  if (chunks.length > 0) {
    const prompt = dependencies.buildPrompt({
      question: input.question,
      chunks,
      history: history.map(({ role, content }) => ({ role, content })),
    });
    const generated = await dependencies.generateAnswer(prompt);
    const generatedCitations = answerCitations(chunks, generated.usedSources);
    if (
      generated.answerable &&
      generated.answer.trim().length > 0 &&
      generatedCitations.length > 0
    ) {
      answer = generated.answer;
      answered = true;
      citations = generatedCitations;
    }
  }

  const saved = await dependencies.saveExchange({
    userId,
    conversationId: input.conversationId ?? null,
    title: input.question.slice(0, CONVERSATION_TITLE_MAX_LENGTH),
    question: input.question,
    answer,
    answered,
    citations: citations.map(({ chunkId, score }) => ({ chunkId, score })),
  });

  return {
    conversationId: saved.conversationId,
    message: {
      id: saved.assistantMessage.id,
      role: "assistant",
      content: answer,
      answered,
      createdAt: saved.assistantMessage.createdAt,
      citations,
    },
  };
}
