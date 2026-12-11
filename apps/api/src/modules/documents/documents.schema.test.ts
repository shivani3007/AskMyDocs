import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import {
  documentIdParamSchema,
  listQuerySchema,
} from "./documents.schema";

test("document list query applies defaults and coerces numeric values", () => {
  assert.deepEqual(listQuerySchema.parse({}), { limit: 50, offset: 0 });
  assert.deepEqual(listQuerySchema.parse({ limit: "25", offset: "10" }), {
    limit: 25,
    offset: 10,
  });
});

test("document list query rejects values outside the supported range", () => {
  assert.throws(() => listQuerySchema.parse({ limit: "101" }), z.ZodError);
  assert.throws(() => listQuerySchema.parse({ offset: "-1" }), z.ZodError);
});

test("document id validation reports the safe invalid-id message", () => {
  assert.throws(
    () => documentIdParamSchema.parse({ id: "not-a-uuid" }),
    (error: unknown) =>
      error instanceof z.ZodError &&
      error.issues[0]?.message === "Invalid document id"
  );
});
