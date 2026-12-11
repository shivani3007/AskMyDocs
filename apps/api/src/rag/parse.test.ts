import assert from "node:assert/strict";
import test from "node:test";
import { ALLOWED_UPLOAD_TYPES } from "../config/constants";
import { IngestionError } from "./errors";
import { parseDocument } from "./parse";

test("plain text is split into paragraphs with no page metadata", async () => {
  const parsed = await parseDocument(
    Buffer.from("First paragraph.\n\nSecond paragraph.", "utf8"),
    "text/plain"
  );

  assert.equal(parsed.pageCount, null);
  assert.deepEqual(
    parsed.blocks.map(({ type, text, page }) => ({ type, text, page })),
    [
      { type: "text", text: "First paragraph.", page: null },
      { type: "text", text: "Second paragraph.", page: null },
    ]
  );
});

test("Markdown tables are detected and blank lines separate paragraphs", async () => {
  const parsed = await parseDocument(
    Buffer.from(
      [
        "First paragraph.",
        "",
        "Second paragraph.",
        "",
        "| Name | Value |",
        "| --- | --- |",
        "| A | 1 |",
        "",
        "Final paragraph.",
      ].join("\n"),
      "utf8"
    ),
    "text/markdown"
  );

  assert.equal(parsed.pageCount, null);
  assert.deepEqual(
    parsed.blocks.map(({ type, page }) => ({ type, page })),
    [
      { type: "text", page: null },
      { type: "text", page: null },
      { type: "table", page: null },
      { type: "text", page: null },
    ]
  );
  assert.equal(parsed.blocks[2].text, "| Name | Value |\n| --- | --- |\n| A | 1 |");
});

test("empty text input raises an ingestion error", async () => {
  await assert.rejects(
    parseDocument(Buffer.alloc(0), "text/plain"),
    IngestionError
  );
});

test("unsupported MIME types raise an ingestion error", async () => {
  await assert.rejects(
    parseDocument(Buffer.from("data"), "application/octet-stream"),
    IngestionError
  );
});

test("DOCX MIME type routes through the Word parser", async () => {
  await assert.rejects(
    parseDocument(Buffer.from("not a DOCX"), ALLOWED_UPLOAD_TYPES[".docx"]),
    (error: unknown) =>
      error instanceof IngestionError &&
      error.message === "Could not read this Word document (it may be corrupted)"
  );
});
