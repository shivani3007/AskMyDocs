import { TextDecoder } from "util";
import type { PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.js";
import {
  MIN_EXTRACTED_CHARS,
  MAX_PDF_PAGES,
  PDF_CELL_GAP_MULTIPLIER,
  PDF_ITEM_SPACE_GAP_MULTIPLIER,
  PDF_LINE_Y_TOLERANCE,
  PDF_PARAGRAPH_GAP_MULTIPLIER,
  PDF_TABLE_MIN_CELLS,
  PDF_TABLE_MIN_ROWS,
} from "../config/constants";
import { IngestionError } from "./errors";
import { parseDocx } from "./docx";
import { Block, ParsedDocument } from "./types";

const PDF_READ_ERROR =
  "Could not read this PDF (it may be corrupted or password-protected)";
const PDF_SCAN_ERROR =
  "No readable text found. This looks like a scanned document, and OCR is not supported yet";
const EMPTY_TEXT_ERROR = "The file contains no readable text";

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
}

interface PositionedTextItem extends PdfTextItem {
  x: number;
  y: number;
  characterWidth: number;
}

interface PdfLine {
  y: number;
  items: PositionedTextItem[];
  cells: string[];
  text: string;
}

function isPdfTextItem(item: unknown): item is PdfTextItem {
  if (typeof item !== "object" || item === null) {
    return false;
  }

  if (!("str" in item) || typeof item.str !== "string") {
    return false;
  }

  if (!("transform" in item) || !Array.isArray(item.transform)) {
    return false;
  }

  return "width" in item && typeof item.width === "number";
}

function normalizePdfText(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function itemCellWidth(item: PositionedTextItem): number {
  return item.characterWidth;
}

function itemGap(left: PositionedTextItem, right: PositionedTextItem): number {
  return right.x - (left.x + Math.abs(left.width));
}

function joinCell(items: PositionedTextItem[]): string {
  let text = "";
  let previous: PositionedTextItem | undefined;

  for (const item of items) {
    const part = item.str;
    if (
      text &&
      previous &&
      !/\s$/.test(text) &&
      !/^\s/.test(part) &&
      itemGap(previous, item) >
        ((itemCellWidth(previous) + itemCellWidth(item)) / 2) *
          PDF_ITEM_SPACE_GAP_MULTIPLIER
    ) {
      text += " ";
    }
    text += part;
    previous = item;
  }

  return normalizePdfText(text);
}

function makeLine(items: PositionedTextItem[], y: number): PdfLine {
  const cells: PositionedTextItem[][] = [];
  let cell: PositionedTextItem[] = [];

  for (const item of items) {
    const previous = cell[cell.length - 1];
    if (
      previous &&
      itemGap(previous, item) >
        ((itemCellWidth(previous) + itemCellWidth(item)) / 2) *
          PDF_CELL_GAP_MULTIPLIER
    ) {
      cells.push(cell);
      cell = [];
    }
    cell.push(item);
  }

  if (cell.length > 0) {
    cells.push(cell);
  }

  const cellTexts = cells.map(joinCell).filter(Boolean);
  return {
    y,
    items,
    cells: cellTexts,
    text: cellTexts.join(" "),
  };
}

function getPdfLines(items: unknown[]): PdfLine[] {
  const lines: Array<{ y: number; items: PositionedTextItem[] }> = [];

  for (const item of items) {
    if (!isPdfTextItem(item) || !item.str.trim()) {
      continue;
    }

    const x = Number(item.transform[4]);
    const y = Number(item.transform[5]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      continue;
    }

    const characterWidth = Math.abs(item.width) / item.str.length;
    const positioned: PositionedTextItem = {
      ...item,
      x,
      y,
      characterWidth,
    };
    const line = lines.find(
      (candidate) => Math.abs(candidate.y - y) <= PDF_LINE_Y_TOLERANCE
    );

    if (line) {
      line.items.push(positioned);
    } else {
      lines.push({ y, items: [positioned] });
    }
  }

  return lines
    .map(({ y, items: lineItems }) =>
      makeLine(
        lineItems.sort((left, right) => left.x - right.x),
        y
      )
    )
    .sort((left, right) => right.y - left.y);
}

function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function normalLineSpacing(lines: PdfLine[]): number {
  const gaps: number[] = [];
  for (let index = 1; index < lines.length; index += 1) {
    const gap = lines[index - 1].y - lines[index].y;
    if (gap > 0) {
      gaps.push(gap);
    }
  }
  return median(gaps);
}

function countTabularLines(lines: PdfLine[], start: number): number {
  let count = 0;
  for (
    let index = start;
    index < lines.length && lines[index].cells.length >= PDF_TABLE_MIN_CELLS;
    index += 1
  ) {
    count += 1;
  }
  return count;
}

function pdfPageBlocks(lines: PdfLine[], page: number): Block[] {
  const blocks: Block[] = [];
  const spacing = normalLineSpacing(lines);
  let paragraphLines: string[] = [];
  let previousLine: PdfLine | undefined;

  const flushParagraph = () => {
    const text = normalizePdfText(paragraphLines.join(" "));
    if (text) {
      blocks.push({ type: "text", text, page });
    }
    paragraphLines = [];
    previousLine = undefined;
  };

  for (let index = 0; index < lines.length; ) {
    const line = lines[index];
    const tableRows = countTabularLines(lines, index);

    if (tableRows >= PDF_TABLE_MIN_ROWS) {
      flushParagraph();
      const rows = lines
        .slice(index, index + tableRows)
        .map((tableLine) =>
          tableLine.cells.map(normalizePdfText).join(" | ")
        );
      const text = rows.join("\n").trim();
      if (text) {
        blocks.push({ type: "table", text, page });
      }
      index += tableRows;
      continue;
    }

    const text = normalizePdfText(line.text);
    if (text) {
      if (
        previousLine &&
        previousLine.y - line.y > spacing * PDF_PARAGRAPH_GAP_MULTIPLIER
      ) {
        flushParagraph();
      }
      paragraphLines.push(text);
      previousLine = line;
    }
    index += 1;
  }

  flushParagraph();
  return blocks;
}

async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  let document: PDFDocumentProxy | undefined;
  let destroyLoadingTask: (() => Promise<void>) | undefined;

  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.js");
    pdfjs.GlobalWorkerOptions.workerSrc = require.resolve(
      "pdfjs-dist/legacy/build/pdf.worker.js"
    );
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      useSystemFonts: true,
      disableFontFace: true,
    });
    destroyLoadingTask = () => loadingTask.destroy();
    document = await loadingTask.promise;

    if (document.numPages > MAX_PDF_PAGES) {
      throw new IngestionError(
        `PDF has too many pages (max ${MAX_PDF_PAGES})`
      );
    }

    const blocks: Block[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      blocks.push(...pdfPageBlocks(getPdfLines(content.items), pageNumber));
    }

    const extractedLength = blocks.reduce(
      (length, block) => length + block.text.length,
      0
    );
    if (extractedLength < MIN_EXTRACTED_CHARS) {
      throw new IngestionError(PDF_SCAN_ERROR);
    }

    return { pageCount: document.numPages, blocks };
  } catch (error) {
    if (error instanceof IngestionError) {
      throw error;
    }
    console.error("PDF parsing failed", {
      errorType: error instanceof Error ? error.name : typeof error,
      errorMessage:
        error instanceof Error ? error.message.slice(0, 500) : undefined,
    });
    throw new IngestionError(PDF_READ_ERROR);
  } finally {
    if (document) {
      await document.destroy().catch(() => undefined);
    } else if (destroyLoadingTask) {
      await destroyLoadingTask().catch(() => undefined);
    }
  }
}

function decodeText(buffer: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true })
      .decode(buffer)
      .replace(/\0/g, "")
      .replace(/\r\n?/g, "\n");
  } catch {
    throw new IngestionError("The file is not valid UTF-8");
  }
}

function textBlocks(text: string, page: number | null): Block[] {
  return text
    .split(/\n[ \t]*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => ({ type: "text", text: paragraph, page }));
}

function parsePlainText(buffer: Buffer): ParsedDocument {
  const blocks = textBlocks(decodeText(buffer), null);
  if (blocks.length === 0) {
    throw new IngestionError(EMPTY_TEXT_ERROR);
  }
  return { pageCount: null, blocks };
}

function isMarkdownTable(lines: string[]): boolean {
  return (
    lines.length >= 2 &&
    lines.some((line) => /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(line))
  );
}

function parseMarkdown(buffer: Buffer): ParsedDocument {
  const lines = decodeText(buffer).split("\n");
  const blocks: Block[] = [];
  let pendingText: string[] = [];

  const flushText = () => {
    blocks.push(...textBlocks(pendingText.join("\n"), null));
    pendingText = [];
  };

  for (let index = 0; index < lines.length; ) {
    if (!lines[index].startsWith("|")) {
      pendingText.push(lines[index]);
      index += 1;
      continue;
    }

    const tableLines: string[] = [];
    while (index < lines.length && lines[index].startsWith("|")) {
      tableLines.push(lines[index]);
      index += 1;
    }

    if (!isMarkdownTable(tableLines)) {
      pendingText.push(...tableLines);
      continue;
    }

    flushText();
    const text = tableLines.join("\n");
    if (text.trim()) {
      blocks.push({ type: "table", text, page: null });
    }
  }

  flushText();
  if (blocks.length === 0) {
    throw new IngestionError(EMPTY_TEXT_ERROR);
  }
  return { pageCount: null, blocks };
}

export async function parseDocument(
  buffer: Buffer,
  mimeType: string
): Promise<ParsedDocument> {
  if (mimeType === "application/pdf") {
    return parsePdf(buffer);
  }

  if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return parseDocx(buffer);
  }

  if (mimeType === "text/plain") {
    return parsePlainText(buffer);
  }

  if (mimeType === "text/markdown") {
    return parseMarkdown(buffer);
  }

  throw new IngestionError("Unsupported file type");
}
