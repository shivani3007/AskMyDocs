export type DocumentStatus = "processing" | "ready" | "failed";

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
