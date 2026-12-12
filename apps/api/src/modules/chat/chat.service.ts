import { AppError } from "../../utils/AppError";
import {
  CHAT_HISTORY_MESSAGES,
  CITATION_SNIPPET_CHARS,
  CONVERSATION_TITLE_MAX_LENGTH,
  CONVERSATIONS_LIST_DEFAULT_LIMIT,
  HTTP_STATUS,
  NO_ANSWER_MESSAGE,
} from "../../config/constants";
import { IngestionError } from "../../rag/errors";
import { embedQuery } from "../../rag/embed";
import { generateAnswer, ModelAnswer } from "../../rag/llm";
import { buildPrompt } from "../../rag/prompt";
import { rewriteQuestion as rewriteFollowUpQuestion } from "../../rag/rewrite";
import type { RewriteHistoryMessage } from "../../rag/rewrite";
import { RetrievedChunk, retrieveChunks } from "../../rag/retrieve";
import {
  findConversationForUser,
  ConversationRow,
  countConversations as countConversationsRepository,
  ConversationCitationRow,
  ConversationListItem,
  deleteConversation as deleteConversationRepository,
  findCitationsForMessages,
  findConversationMessages,
  ConversationMessageRow,
  getRecentMessages,
  listConversations as listConversationsRepository,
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
  rewriteQuestion: (
    question: string,
    history: RewriteHistoryMessage[]
  ) => Promise<string>;
  retrieveChunks: (
    userId: string,
    question: string,
    embedding: number[]
  ) => Promise<RetrievedChunk[]>;
  buildPrompt: typeof buildPrompt;
  generateAnswer: (prompt: ReturnType<typeof buildPrompt>) => Promise<ModelAnswer>;
  saveExchange: (exchange: Parameters<typeof saveExchange>[0]) => Promise<SavedExchange>;
  listConversations: typeof listConversationsRepository;
  countConversations: typeof countConversationsRepository;
  findConversationMessages: typeof findConversationMessages;
  findCitationsForMessages: typeof findCitationsForMessages;
  deleteConversation: typeof deleteConversationRepository;
}

const defaultDependencies: ChatDependencies = {
  findConversationForUser,
  getRecentMessages,
  embedQuery,
  rewriteQuestion: rewriteFollowUpQuestion,
  retrieveChunks,
  buildPrompt,
  generateAnswer,
  saveExchange,
  listConversations: listConversationsRepository,
  countConversations: countConversationsRepository,
  findConversationMessages,
  findCitationsForMessages,
  deleteConversation: deleteConversationRepository,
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

  let searchQuery = input.question;
  if (history.some((message) => message.role === "user")) {
    try {
      searchQuery = await dependencies.rewriteQuestion(input.question, history);
    } catch {
      searchQuery = input.question;
    }
  }

  let queryEmbedding: number[];
  try {
    queryEmbedding = await dependencies.embedQuery(searchQuery);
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
    searchQuery,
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

export async function listConversations(
  userId: string,
  limit: number = CONVERSATIONS_LIST_DEFAULT_LIMIT,
  offset = 0,
  overrides: Partial<ChatDependencies> = {}
): Promise<{ conversations: ConversationListItem[]; total: number }> {
  const dependencies = { ...defaultDependencies, ...overrides };
  const [conversations, total] = await Promise.all([
    dependencies.listConversations(userId, limit, offset),
    dependencies.countConversations(userId),
  ]);
  return { conversations, total };
}

export async function getConversation(
  userId: string,
  id: string,
  overrides: Partial<ChatDependencies> = {}
): Promise<{
  conversation: { id: string; title: string | null; createdAt: Date };
  messages: Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
    answered: boolean | null;
    createdAt: Date;
    citations: ChatCitation[];
  }>;
}> {
  const dependencies = { ...defaultDependencies, ...overrides };
  const conversation = await dependencies.findConversationForUser(id, userId);
  if (!conversation) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Conversation not found");
  }

  const messages = await dependencies.findConversationMessages(id, userId);
  const citationRows = await dependencies.findCitationsForMessages(
    messages.map((message) => message.id),
    userId
  );
  const citationsByMessage = new Map<string, ConversationCitationRow[]>();
  for (const citation of citationRows) {
    const messageCitations = citationsByMessage.get(citation.message_id) ?? [];
    messageCitations.push(citation);
    citationsByMessage.set(citation.message_id, messageCitations);
  }

  return {
    conversation: {
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.created_at,
    },
    messages: messages.map((message: ConversationMessageRow) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      answered: message.role === "user" ? null : message.answered,
      createdAt: message.created_at,
      citations: (citationsByMessage.get(message.id) ?? [])
        .sort((left, right) => left.rank - right.rank)
        .map((citation) => ({
          chunkId: citation.chunk_id,
          documentId: citation.document_id,
          filename: citation.filename,
          pageStart: citation.page_start,
          pageEnd: citation.page_end,
          snippet: citation.snippet,
          score: citation.score ?? 0,
        })),
    })),
  };
}

export async function deleteConversation(
  userId: string,
  id: string,
  overrides: Partial<ChatDependencies> = {}
): Promise<void> {
  const dependencies = { ...defaultDependencies, ...overrides };
  const deleted = await dependencies.deleteConversation(id, userId);
  if (!deleted) {
    throw new AppError(HTTP_STATUS.NOT_FOUND, "Conversation not found");
  }
}
