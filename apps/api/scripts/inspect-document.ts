import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  ALLOWED_UPLOAD_TYPES,
  INSPECT_PREVIEW_CHARS,
  INSPECT_PREVIEW_CHUNKS,
} from "../src/config/constants";
import { IngestionError } from "../src/rag/errors";
import { parseDocument } from "../src/rag/parse";
import { chunkBlocks } from "../src/rag/chunk";

async function main(): Promise<void> {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error("Usage: npm run inspect -- <path-to-file>");
    process.exitCode = 1;
    return;
  }

  try {
    const extension = path.extname(filePath).toLowerCase();
    const mimeType = Object.entries(ALLOWED_UPLOAD_TYPES).find(
      ([allowedExtension]) => allowedExtension === extension
    )?.[1];
    if (!mimeType) {
      throw new IngestionError("Unsupported file type");
    }

    const buffer = await readFile(filePath);
    const parsed = await parseDocument(buffer, mimeType);
    const chunks = chunkBlocks(parsed.blocks);
    const tokenCounts = chunks.map((chunk) => chunk.tokenCount);
    const minimum = tokenCounts.length > 0 ? Math.min(...tokenCounts) : 0;
    const maximum = tokenCounts.length > 0 ? Math.max(...tokenCounts) : 0;
    const average =
      tokenCounts.length > 0
        ? tokenCounts.reduce((sum, count) => sum + count, 0) /
          tokenCounts.length
        : 0;
    const textChunks = chunks.filter((chunk) => chunk.type === "text").length;
    const tableChunks = chunks.filter((chunk) => chunk.type === "table").length;

    console.log(`Page count: ${parsed.pageCount ?? "n/a"}`);
    console.log(`Blocks: ${parsed.blocks.length}`);
    console.log(
      `Chunks: ${chunks.length} (text: ${textChunks}, table: ${tableChunks})`
    );
    console.log(
      `Tokens per chunk: min ${minimum}, average ${average.toFixed(1)}, max ${maximum}`
    );

    for (const chunk of chunks.slice(0, INSPECT_PREVIEW_CHUNKS)) {
      const pages =
        chunk.pageStart === null
          ? "n/a"
          : chunk.pageStart === chunk.pageEnd
            ? String(chunk.pageStart)
            : `${chunk.pageStart}-${chunk.pageEnd}`;
      console.log(
        `Chunk ${chunk.index} (${chunk.type}; pages ${pages}; tokens ${chunk.tokenCount}):`
      );
      console.log(chunk.content.slice(0, INSPECT_PREVIEW_CHARS));
    }

    const firstTable = chunks.find((chunk) => chunk.type === "table");
    if (firstTable) {
      console.log(`First table chunk (${firstTable.index}):`);
      console.log(firstTable.content);
    }
  } catch (error) {
    if (error instanceof IngestionError) {
      console.error(error.message);
    } else {
      console.error("Could not inspect this file");
    }
    process.exitCode = 1;
  }
}

void main();
