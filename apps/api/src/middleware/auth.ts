import { RequestHandler } from "express";
import { HTTP_STATUS } from "../config/constants";
import { AppError } from "../utils/AppError";
import { findUserById } from "../modules/auth/auth.repository";
import {
  clearCookieOptions,
  COOKIE_NAME,
  verifyToken,
} from "../modules/auth/token";

export const requireAuth: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies?.[COOKIE_NAME];

  if (typeof token !== "string" || token.length === 0) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  let userId: string;
  try {
    ({ userId } = verifyToken(token));
  } catch {
    res.clearCookie(COOKIE_NAME, clearCookieOptions());
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  const user = await findUserById(userId);
  if (!user) {
    res.clearCookie(COOKIE_NAME, clearCookieOptions());
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  req.user = { id: user.id, email: user.email };
  next();
};
