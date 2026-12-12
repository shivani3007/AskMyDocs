import {
  CHAT_REQUEST_TIMEOUT_MS,
  CONVERSATIONS_PAGE_SIZE,
  LIST_PAGE_SIZE,
} from "@/lib/constants";
import type {
  ChatResponse,
  ConversationDetail,
  ConversationSummary,
  Document,
  ListResponse,
  UploadResponse,
} from "@/lib/types";

export type User = {
  id: string;
  email: string;
  createdAt: string;
};

type AuthResponse = {
  user: User;
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function originalFileUrl(
  id: string,
  { download = false }: { download?: boolean } = {},
): string {
  const url = `/api/documents/${encodeURIComponent(id)}/file`;
  return download ? `${url}?download=1` : url;
}

type ApiFetchOptions = {
  method?: string;
  body?: unknown;
  redirectOnUnauthorized?: boolean;
  signal?: AbortSignal;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFormData(value: unknown): value is FormData {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

function parseJson(text: string): unknown {
  if (!text) {
    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function getFieldErrors(value: unknown): Record<string, string> {
  if (!isRecord(value) || !Array.isArray(value.details)) {
    return {};
  }

  return Object.fromEntries(
    value.details.flatMap((detail: unknown) => {
      if (
        isRecord(detail) &&
        typeof detail.field === "string" &&
        typeof detail.message === "string"
      ) {
        return [[detail.field, detail.message]];
      }

      return [];
    }),
  );
}

export async function apiFetch<T>(
  path: string,
  {
    method = "GET",
    body,
    redirectOnUnauthorized = true,
    signal,
  }: ApiFetchOptions = {},
): Promise<T> {
  const headers = new Headers();
  const hasBody = body !== undefined;
  const isMultipart = isFormData(body);

  if (hasBody && !isMultipart) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: hasBody ? (isMultipart ? body : JSON.stringify(body)) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
  } catch {
    throw new ApiError(
      0,
      "Cannot reach the server. Please try again.",
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const payload = parseJson(text);

  if (!response.ok) {
    if (
      response.status === 401 &&
      redirectOnUnauthorized &&
      typeof window !== "undefined"
    ) {
      window.location.replace("/login?sessionExpired=1");
    }

    const message =
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "Something went wrong";

    throw new ApiError(
      response.status,
      message,
      getFieldErrors(payload),
    );
  }

  if (!text) {
    return undefined as T;
  }

  if (payload === undefined) {
    throw new ApiError(response.status, "Something went wrong");
  }

  return payload as T;
}

export function signup(email: string, password: string) {
  return apiFetch<AuthResponse>("/auth/signup", {
    method: "POST",
    body: { email, password },
    redirectOnUnauthorized: false,
  });
}

export function login(email: string, password: string) {
  return apiFetch<AuthResponse>("/auth/login", {
    method: "POST",
    body: { email, password },
    redirectOnUnauthorized: false,
  });
}

export async function logout(): Promise<void> {
  await apiFetch<void>("/auth/logout", {
    method: "POST",
    redirectOnUnauthorized: false,
  });
}

export function getMe() {
  return apiFetch<AuthResponse>("/auth/me", {
    redirectOnUnauthorized: true,
  });
}

export function listDocuments(
  limit = LIST_PAGE_SIZE,
  offset = 0,
): Promise<ListResponse> {
  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });

  return apiFetch<ListResponse>(`/documents?${query}`, {
    redirectOnUnauthorized: true,
  });
}

export async function getOriginalText(
  id: string,
  signal?: AbortSignal,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(originalFileUrl(id), {
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw new ApiError(
      0,
      "Cannot reach the server. Please try again.",
    );
  }

  const text = await response.text();
  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") {
      window.location.replace("/login?sessionExpired=1");
    }

    const payload = parseJson(text);
    const message =
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "Something went wrong";
    throw new ApiError(response.status, message, getFieldErrors(payload));
  }

  return text;
}

export async function deleteDocument(
  id: string,
): Promise<{ message: string; deletedConversations: number }> {
  const response = await apiFetch<{
    message: string;
    deletedConversations?: number;
  }>(`/documents/${encodeURIComponent(id)}`, {
    method: "DELETE",
    redirectOnUnauthorized: true,
  });
  return {
    ...response,
    deletedConversations: response.deletedConversations ?? 0,
  };
}

export async function uploadDocument(file: File): Promise<UploadResponse> {
  const uploadSession = await apiFetch<
    | { provider: "disk" }
    | {
        provider: "vercel-blob";
        storageKey: string;
        contentType: string;
      }
  >("/documents/upload-session", {
    method: "POST",
    body: { filename: file.name, sizeBytes: file.size },
    redirectOnUnauthorized: true,
  });

  if (uploadSession.provider === "vercel-blob") {
    const { uploadPresigned } = await import("@vercel/blob/client");
    await uploadPresigned(uploadSession.storageKey, file, {
      access: "private",
      contentType: uploadSession.contentType,
      handleUploadUrl: "/api/documents/blob-upload",
    });

    return apiFetch<UploadResponse>("/documents/upload-complete", {
      method: "POST",
      body: {
        filename: file.name,
        storageKey: uploadSession.storageKey,
      },
      redirectOnUnauthorized: true,
    });
  }

  const formData = new FormData();
  formData.append("file", file);

  return apiFetch<UploadResponse>("/documents", {
    method: "POST",
    body: formData,
    redirectOnUnauthorized: true,
  });
}

export function retryDocument(id: string): Promise<{ document: Document }> {
  return apiFetch<{ document: Document }>(
    `/documents/${encodeURIComponent(id)}/retry`,
    {
      method: "POST",
      redirectOnUnauthorized: true,
    },
  );
}

export async function askQuestion(
  question: string,
  conversationId: string | null,
  signal?: AbortSignal,
): Promise<ChatResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CHAT_REQUEST_TIMEOUT_MS);
  const abortFromCaller = () => controller.abort();

  if (signal?.aborted) {
    abortFromCaller();
  } else {
    signal?.addEventListener("abort", abortFromCaller, { once: true });
  }

  try {
    return await apiFetch<ChatResponse>("/chat", {
      method: "POST",
      body: conversationId ? { question, conversationId } : { question },
      redirectOnUnauthorized: true,
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) {
      throw new ApiError(0, "This is taking too long. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abortFromCaller);
  }
}

export function listConversations(
  limit = CONVERSATIONS_PAGE_SIZE,
  offset = 0,
): Promise<{ conversations: ConversationSummary[]; total: number }> {
  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  return apiFetch<{ conversations: ConversationSummary[]; total: number }>(
    `/chat/conversations?${query}`,
    {
      redirectOnUnauthorized: true,
    },
  );
}

export function getConversation(
  id: string,
  signal?: AbortSignal,
): Promise<ConversationDetail> {
  return apiFetch<ConversationDetail>(
    `/chat/conversations/${encodeURIComponent(id)}`,
    {
      redirectOnUnauthorized: true,
      signal,
    },
  );
}

export async function deleteConversation(id: string): Promise<void> {
  await apiFetch<unknown>(`/chat/conversations/${encodeURIComponent(id)}`, {
    method: "DELETE",
    redirectOnUnauthorized: true,
  });
}
