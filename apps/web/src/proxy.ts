import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const hasAccessToken = request.cookies.has("access_token");
  const { pathname } = request.nextUrl;

  if (pathname === "/login" || pathname === "/signup") {
    const recoveringExpiredSession =
      pathname === "/login" &&
      request.nextUrl.searchParams.get("sessionExpired") === "1";
    if (hasAccessToken && !recoveringExpiredSession) {
      return NextResponse.redirect(new URL("/documents", request.url));
    }
    return NextResponse.next();
  }

  const isProtectedAppPath =
    pathname === "/documents" ||
    pathname.startsWith("/documents/") ||
    pathname === "/chat" ||
    pathname.startsWith("/chat/");

  if (isProtectedAppPath && !hasAccessToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set(
      "next",
      `${pathname}${request.nextUrl.search}`,
    );
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*", // Apply the configured request-body limit to upload rewrites.
    "/documents/:path*",
    "/chat/:path*",
    "/login",
    "/signup",
  ],
};
