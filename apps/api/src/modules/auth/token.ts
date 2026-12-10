import jwt from "jsonwebtoken";
import { env } from "../../config/env";

export const COOKIE_NAME = "access_token";

export function signToken(userId: string): string {
  return jwt.sign(
    { sub: userId },
    env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: `${env.JWT_EXPIRES_IN_DAYS}d`,
    }
  );
}

export function verifyToken(token: string): { userId: string } {
  const payload = jwt.verify(token, env.JWT_SECRET, {
    algorithms: ["HS256"],
  });

  if (typeof payload === "string" || typeof payload.sub !== "string") {
    throw new Error("Invalid token subject");
  }

  return { userId: payload.sub };
}

function baseCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.NODE_ENV === "production",
    path: "/",
  };
}

export function cookieOptions() {
  return {
    ...baseCookieOptions(),
    maxAge: env.JWT_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function clearCookieOptions() {
  return baseCookieOptions();
}
