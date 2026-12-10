import { RequestHandler } from "express";
import { HTTP_STATUS } from "../../config/constants";
import { LoginInput, SignupInput } from "./auth.schema";
import { login, signup } from "./auth.service";
import {
  clearCookieOptions,
  cookieOptions,
  COOKIE_NAME,
} from "./token";
import { AppError } from "../../utils/AppError";

export const signupController: RequestHandler<
  Record<string, never>,
  { user: { id: string; email: string; createdAt: Date } },
  SignupInput
> = async (req, res) => {
  const user = await signup(req.body.email, req.body.password);
  res.status(HTTP_STATUS.CREATED).json({ user });
};

export const loginController: RequestHandler<
  Record<string, never>,
  { user: { id: string; email: string; createdAt: Date } },
  LoginInput
> = async (req, res) => {
  const { user, token } = await login(req.body.email, req.body.password);
  res.cookie(COOKIE_NAME, token, cookieOptions());
  res.status(HTTP_STATUS.OK).json({ user });
};

export const meController: RequestHandler = (req, res) => {
  if (!req.user) {
    throw new AppError(HTTP_STATUS.UNAUTHORIZED, "Not authenticated");
  }

  res.setHeader("Cache-Control", "no-store");
  res.status(HTTP_STATUS.OK).json({ user: req.user });
};

export const logoutController: RequestHandler = (_req, res) => {
  res.clearCookie(COOKIE_NAME, clearCookieOptions());
  res.status(HTTP_STATUS.NO_CONTENT).end();
};
