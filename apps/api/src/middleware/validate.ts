import { RequestHandler } from "express";
import { z } from "zod";

export type ValidationSource = "body" | "query" | "params";

export function validate(
  schema: z.ZodType,
  source: ValidationSource = "body"
): RequestHandler {
  return (req, res, next) => {
    try {
      const input =
        source === "body"
          ? req.body
          : source === "query"
            ? req.query
            : req.params;
      const parsed = schema.parse(input);
      if (source === "body") {
        req.body = parsed;
      } else {
        res.locals[source] = parsed;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
