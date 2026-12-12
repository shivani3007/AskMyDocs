import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import {
  documentIdParamSchema,
  listQuerySchema,
  sanitizeFilename,
  uploadCompleteSchema,
  uploadSessionSchema,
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

test("upload session validation requires a positive integer size", () => {
  assert.deepEqual(
    uploadSessionSchema.parse({ filename: "report.pdf", sizeBytes: 120 }),
    { filename: "report.pdf", sizeBytes: 120 }
  );
  assert.throws(
    () => uploadSessionSchema.parse({ filename: "report.pdf", sizeBytes: 0 }),
    z.ZodError
  );
});

test("upload completion validation requires a storage key and filename", () => {
  assert.deepEqual(
    uploadCompleteSchema.parse({
      filename: "report.pdf",
      storageKey: "user-id/document-id.pdf",
    }),
    { filename: "report.pdf", storageKey: "user-id/document-id.pdf" }
  );
  assert.throws(
    () => uploadCompleteSchema.parse({ filename: "report.pdf" }),
    z.ZodError
  );
});

test("UTF-8 upload filenames are not re-decoded as Latin-1", () => {
  assert.equal(sanitizeFilename("résumé.pdf", "utf8"), "résumé.pdf");
});
