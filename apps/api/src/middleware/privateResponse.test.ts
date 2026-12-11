import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import test from "node:test";
import { errorHandler } from "./error";
import { authRouter } from "../modules/auth/auth.routes";
import { cookieOptions, clearCookieOptions, COOKIE_NAME } from "../modules/auth/token";
import { chatRouter } from "../modules/chat/chat.routes";
import { documentsRouter } from "../modules/documents/documents.routes";

test("authenticated API routers mark responses private and vary by cookie", async () => {
  const app = express();
  app.use("/auth", authRouter);
  app.use("/documents", documentsRouter);
  app.use("/chat", chatRouter);
  app.use(errorHandler);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    for (const path of [
      "/auth/me",
      "/documents",
      "/chat/conversations",
    ]) {
      const response = await fetch(`${origin}${path}`);
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.match(response.headers.get("vary") ?? "", /(?:^|,\s*)cookie(?:,|$)/i);
    }

    const logoutResponse = await fetch(`${origin}/auth/logout`, {
      method: "POST",
      headers: { Cookie: "access_token=old-token" },
    });
    assert.equal(logoutResponse.status, 204);
    assert.equal(logoutResponse.headers.get("cache-control"), "no-store");
    assert.match(logoutResponse.headers.get("vary") ?? "", /cookie/i);

    const clearedCookie = logoutResponse.headers.get("set-cookie") ?? "";
    assert.match(clearedCookie, /^access_token=;/);
    assert.match(clearedCookie, /;\s*Path=\//i);
    assert.match(clearedCookie, /;\s*HttpOnly(?:;|$)/i);
    assert.match(clearedCookie, /;\s*SameSite=Lax(?:;|$)/i);
    assert.match(clearedCookie, /;\s*Expires=Thu, 01 Jan 1970/i);
    assert.equal(
      /;\s*Secure(?:;|$)/i.test(clearedCookie),
      cookieOptions().secure
    );
    assert.equal(COOKIE_NAME, "access_token");
    assert.deepEqual(clearCookieOptions(), {
      httpOnly: cookieOptions().httpOnly,
      sameSite: cookieOptions().sameSite,
      secure: cookieOptions().secure,
      path: cookieOptions().path,
    });
  } finally {
    server.close();
    await once(server, "close");
  }
});
