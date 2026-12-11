import { RequestHandler } from "express";

export const privateResponse: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.vary("Cookie");
  next();
};
