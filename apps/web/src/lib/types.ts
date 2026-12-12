export type DocumentStatus = "processing" | "ready" | "failed";
export type OriginalFileKind = "pdf" | "text" | "docx" | "unsupported";

export type Document = {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
  isActive: boolean;
  status: DocumentStatus;
  errorMessage: string | null;
  pageCount: number | null;
  chunkCount: number;
  createdAt: string;
};

export type ListResponse = {
  documents: Document[];
  total: number;
};

export type UploadResponse = {
  document: Document;
  duplicate?: boolean;
};

export type Citation = {
  chunkId: string;
  documentId: string;
  filename: string;
  pageStart: number | null;
  pageEnd: number | null;
  snippet: string;
  score: number;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  answered: boolean | null;
  createdAt: string;
  citations: Citation[];
};

export type ChatResponse = {
  conversationId: string;
  message: ChatMessage;
};

export type ConversationSummary = {
  id: string;
  title: string | null;
  createdAt: string;
  lastMessageAt: string;
  messageCount: number;
};

export type ConversationDetail = {
  conversation: {
    id: string;
    title: string | null;
    createdAt: string;
  };
  messages: ChatMessage[];
};
