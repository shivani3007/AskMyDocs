import assert from "node:assert/strict";
import test from "node:test";
import {
  CHARS_PER_TOKEN,
  CHUNK_MAX_TOKENS,
  CHUNK_OVERLAP_TOKENS,
  MAX_CHUNKS_PER_DOCUMENT,
  TABLE_CHUNK_MAX_TOKENS,
} from "../config/constants";
import { IngestionError } from "./errors";
import { chunkBlocks } from "./chunk";
import { Block } from "./types";

test("short text produces one text chunk", () => {
  const chunks = chunkBlocks([
    { type: "text", text: "A short paragraph.", page: null },
  ]);

  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].type, "text");
  assert.equal(chunks[0].content, "A short paragraph.");
});

test("long text is split within the limit and overlaps between chunks", () => {
  const text = Array.from(
    { length: CHUNK_MAX_TOKENS - CHUNK_OVERLAP_TOKENS },
    (_, index) =>
      `Sentence ${index} contains several useful words for document chunk overlap.`
  ).join(" ");
  const chunks = chunkBlocks([{ type: "text", text, page: 1 }]);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.tokenCount <= CHUNK_MAX_TOKENS));
  for (let index = 1; index < chunks.length; index += 1) {
    const previousSentences =
      chunks[index - 1].content.match(/[^.!?]+[.!?]+/gu) ?? [];
    const lastSentence = previousSentences.at(-1)?.trim();
    assert.ok(lastSentence);
    assert.ok(chunks[index].content.includes(lastSentence));
  }
});

test("a long paragraph without blank lines is still split below the limit", () => {
  const repeatedWord = "word ";
  const text = repeatedWord
    .repeat(
      (CHUNK_MAX_TOKENS * CHARS_PER_TOKEN * 2) / repeatedWord.length
    )
    .trim();
  const chunks = chunkBlocks([{ type: "text", text, page: 1 }]);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.tokenCount <= CHUNK_MAX_TOKENS));
});

test("tables stay separate from surrounding text", () => {
  const chunks = chunkBlocks([
    { type: "text", text: "Before the table.", page: 1 },
    { type: "table", text: "| Name | Value |\n| --- | --- |\n| A | 1 |", page: 1 },
    { type: "text", text: "After the table.", page: 2 },
  ]);

  assert.deepEqual(
    chunks.map((chunk) => chunk.type),
    ["text", "table", "text"]
  );
  assert.match(chunks[1].content, /^\| Name \| Value \|/u);
});

test("oversized tables split by rows and repeat the header", () => {
  const header = "| Item | Description |";
  const rows = Array.from(
    { length: Math.ceil(TABLE_CHUNK_MAX_TOKENS / CHUNK_OVERLAP_TOKENS) },
    (_, index) =>
      `| ${index} | ${"cell ".repeat(TABLE_CHUNK_MAX_TOKENS / CHARS_PER_TOKEN)} |`
  );
  const chunks = chunkBlocks([
    { type: "table", text: [header, "| --- | --- |", ...rows].join("\n"), page: 4 },
  ]);

  assert.ok(chunks.length > 1);
  assert.ok(
    chunks.every(
      (chunk) =>
        chunk.type === "table" &&
        chunk.tokenCount <= TABLE_CHUNK_MAX_TOKENS &&
        chunk.content.split("\n")[0] === header
    )
  );
});

test("page bounds include all source pages and remain null for plain text", () => {
  const acrossPages = chunkBlocks([
    { type: "text", text: "First page.", page: 3 },
    { type: "text", text: "Middle page.", page: 6 },
    { type: "text", text: "Last page.", page: 2 },
  ]);
  assert.equal(acrossPages[0].pageStart, 2);
  assert.equal(acrossPages[0].pageEnd, 6);

  const plainText = chunkBlocks([
    { type: "text", text: "No page metadata.", page: null },
  ]);
  assert.equal(plainText[0].pageStart, null);
  assert.equal(plainText[0].pageEnd, null);
});

test("empty block input produces no chunks", () => {
  assert.deepEqual(chunkBlocks([]), []);
});

test("too many chunks raises a safe ingestion error", () => {
  const blocks: Block[] = Array.from(
    { length: MAX_CHUNKS_PER_DOCUMENT + 1 },
    (_, index) => ({
      type: "table",
      text: `| header ${index} |`,
      page: null,
    })
  );

  assert.throws(() => chunkBlocks(blocks), IngestionError);
});
