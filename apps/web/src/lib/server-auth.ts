import { cookies, headers } from "next/headers";
import { AUTH_CHECK_TIMEOUT_MS } from "@/lib/constants";
import type { User } from "@/lib/api";

export type ServerUserResult =
  | { status: "authenticated"; user: User }
  | { status: "unauthenticated" }
  | { status: "unavailable" };

function getFetchErrorCode(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return "TIMEOUT";
  }
  if (error instanceof Error) {
    const cause = error.cause;
    if (
      typeof cause === "object" &&
      cause !== null &&
      "code" in cause &&
      typeof cause.code === "string" &&
      /^[A-Z0-9_]{1,40}$/.test(cause.code)
    ) {
      return cause.code;
    }
  }
  return "FETCH_ERROR";
}

export async function getServerUserFromApi(
  fetcher: typeof fetch,
  apiInternalUrl: string,
  cookieHeader: string,
): Promise<ServerUserResult> {
  const apiBaseUrl = apiInternalUrl.replace(/\/$/, "");
  let response: Response;
  try {
    response = await fetcher(`${apiBaseUrl}/auth/me`, {
      headers: { cookie: cookieHeader },
      cache: "no-store",
      signal: AbortSignal.timeout(AUTH_CHECK_TIMEOUT_MS),
    });
  } catch (error) {
    console.info(`[auth] /auth/me unavailable (${getFetchErrorCode(error)})`);
    return { status: "unavailable" };
  }

  if (response.status !== 200) {
    if (response.status === 401 || response.status === 403) {
      return { status: "unauthenticated" };
    }
    return { status: "unavailable" };
  }

  const result = (await response.json()) as { user: User };
  return { status: "authenticated", user: result.user };
}

function getSameOriginApiBaseUrl(requestHeaders: Headers): string {
  const host =
    requestHeaders.get("x-forwarded-host")?.split(",")[0]?.trim() ??
    requestHeaders.get("host");
  const forwardedProtocol = requestHeaders
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const protocol =
    forwardedProtocol ?? (process.env.NODE_ENV === "development" ? "http" : "https");

  if (!host || (protocol !== "http" && protocol !== "https")) {
    throw new Error("Unable to determine the same-origin API URL");
  }

  const origin = new URL(`${protocol}://${host}`);
  if (
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  ) {
    throw new Error("Unable to determine the same-origin API URL");
  }

  return new URL("/api", origin).toString().replace(/\/$/, "");
}

export async function getServerUser(): Promise<ServerUserResult> {
  const requestHeaders = await headers();
  const cookieHeader = (await cookies()).toString();
  const apiInternalUrl =
    process.env.API_INTERNAL_URL ?? getSameOriginApiBaseUrl(requestHeaders);
  return getServerUserFromApi(fetch, apiInternalUrl, cookieHeader);
}
