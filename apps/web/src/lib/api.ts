import { LIST_PAGE_SIZE } from "@/lib/constants";
import type { Document, ListResponse, UploadResponse } from "@/lib/types";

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

type ApiFetchOptions = {
  method?: string;
  body?: unknown;
  redirectOnUnauthorized?: boolean;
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
    redirectOnUnauthorized = false,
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
  });
}

export function login(email: string, password: string) {
  return apiFetch<AuthResponse>("/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

export async function logout(): Promise<void> {
  await apiFetch<void>("/auth/logout", { method: "POST" });
}

export function getMe() {
  return apiFetch<AuthResponse>("/auth/me");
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

export function uploadDocument(file: File): Promise<UploadResponse> {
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

export async function deleteDocument(id: string): Promise<void> {
  await apiFetch<unknown>(`/documents/${encodeURIComponent(id)}`, {
    method: "DELETE",
    redirectOnUnauthorized: true,
  });
}
