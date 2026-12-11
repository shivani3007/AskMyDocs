import {
  CHARS_PER_TOKEN,
  CHUNK_MAX_TOKENS,
  CHUNK_MIN_TOKENS,
  CHUNK_OVERLAP_TOKENS,
  CHUNK_TARGET_TOKENS,
  MAX_CHUNKS_PER_DOCUMENT,
  TABLE_CHUNK_MAX_TOKENS,
} from "../config/constants";
import { IngestionError } from "./errors";
import { Block, Chunk } from "./types";
import { estimateTokens } from "./tokens";

interface TextSegment {
  text: string;
  page: number | null;
}

interface TextDraft {
  type: "text";
  segments: TextSegment[];
  uniqueSegments: TextSegment[];
}

interface TableDraft {
  type: "table";
  segments: TextSegment[];
}

type ChunkDraft = TextDraft | TableDraft;

function render(segments: TextSegment[]): string {
  return segments.map((segment) => segment.text).join("");
}

function appendWithParagraphBreak(
  segments: TextSegment[],
  segment: TextSegment
): TextSegment[] {
  const result = [...segments];
  if (result.length > 0) {
    result.push({ text: "\n\n", page: null });
  }
  result.push(segment);
  return result;
}

function appendSegmentsWithParagraphBreak(
  left: TextSegment[],
  right: TextSegment[]
): TextSegment[] {
  if (right.length === 0) {
    return [...left];
  }
  return [
    ...left,
    ...(left.length > 0 ? [{ text: "\n\n", page: null }] : []),
    ...right,
  ];
}

function sliceSegments(
  segments: TextSegment[],
  startOffset: number
): TextSegment[] {
  const result: TextSegment[] = [];
  let offset = 0;

  for (const segment of segments) {
    const end = offset + segment.text.length;
    if (end > startOffset) {
      const startInSegment = Math.max(0, startOffset - offset);
      const text = segment.text.slice(startInSegment);
      if (text) {
        result.push({ text, page: segment.page });
      }
    }
    offset = end;
  }

  return result;
}

function overlapStart(content: string, maximumCharacters: number): number {
  const minimumStart = Math.max(0, content.length - maximumCharacters);
  if (minimumStart === 0) {
    return 0;
  }

  const remaining = content.slice(minimumStart);
  const sentenceBoundary = /[.!?](?:["')\]]*)\s+/u.exec(remaining);
  if (sentenceBoundary) {
    return minimumStart + sentenceBoundary.index + sentenceBoundary[0].length;
  }

  const wordBoundary = /\s/u.exec(remaining);
  if (wordBoundary) {
    return minimumStart + wordBoundary.index + wordBoundary[0].length;
  }

  return minimumStart;
}

function makeOverlap(
  previous: TextDraft,
  maximumTokens: number
): TextSegment[] {
  if (maximumTokens <= 0) {
    return [];
  }

  const content = render(previous.segments);
  const maximumCharacters = maximumTokens * CHARS_PER_TOKEN;
  const start = overlapStart(content, maximumCharacters);
  return sliceSegments(previous.segments, start);
}

function addTextUnit(
  current: TextDraft,
  unit: TextSegment
): TextDraft {
  return {
    type: "text",
    segments: appendWithParagraphBreak(current.segments, unit),
    uniqueSegments: appendWithParagraphBreak(current.uniqueSegments, unit),
  };
}

function splitByWords(text: string, maximumTokens: number): string[] {
  const maximumCharacters = maximumTokens * CHARS_PER_TOKEN;
  const parts: string[] = [];
  let current = "";

  for (const word of text.trim().split(/\s+/u).filter(Boolean)) {
    if (estimateTokens(word) > maximumTokens) {
      if (current) {
        parts.push(current);
        current = "";
      }
      const characters = Array.from(word);
      for (let offset = 0; offset < characters.length; offset += maximumCharacters) {
        parts.push(characters.slice(offset, offset + maximumCharacters).join(""));
      }
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (current && estimateTokens(candidate) > maximumTokens) {
      parts.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) {
    parts.push(current);
  }
  return parts;
}

function splitOversizedParagraph(text: string, page: number | null): TextSegment[] {
  if (estimateTokens(text) <= CHUNK_MAX_TOKENS) {
    return [{ text, page }];
  }

  const sentences =
    text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/gu)?.map((part) => part.trim()) ??
    [text];
  const pieces: string[] = [];
  let current = "";

  const appendSentence = (sentence: string) => {
    if (estimateTokens(sentence) > CHUNK_MAX_TOKENS) {
      if (current) {
        pieces.push(current);
        current = "";
      }
      pieces.push(...splitByWords(sentence, CHUNK_TARGET_TOKENS));
      return;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (current && estimateTokens(candidate) > CHUNK_TARGET_TOKENS) {
      pieces.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  };

  for (const sentence of sentences) {
    if (sentence) {
      appendSentence(sentence);
    }
  }
  if (current) {
    pieces.push(current);
  }

  return pieces.map((piece) => ({ text: piece, page }));
}

function pageBounds(segments: TextSegment[]): {
  pageStart: number | null;
  pageEnd: number | null;
} {
  const pages = segments
    .map((segment) => segment.page)
    .filter((page): page is number => page !== null);
  if (pages.length === 0) {
    return { pageStart: null, pageEnd: null };
  }
  return {
    pageStart: Math.min(...pages),
    pageEnd: Math.max(...pages),
  };
}

function makeChunk(
  index: number,
  type: Chunk["type"],
  segments: TextSegment[]
): Chunk | null {
  const content = render(segments).trim();
  if (!content) {
    return null;
  }

  return {
    index,
    content,
    type,
    ...pageBounds(segments),
    tokenCount: estimateTokens(content),
  };
}

function tableSegments(block: Block): TextSegment[] {
  return block.text
    .split(/\r?\n/u)
    .filter((row) => row.trim().length > 0)
    .map((row, index) => ({
      text: index === 0 ? row : `\n${row}`,
      page: block.page,
    }));
}

function splitTable(block: Block): TextSegment[][] {
  const rows = block.text
    .split(/\r?\n/u)
    .filter((row) => row.trim().length > 0);
  if (rows.length === 0) {
    return [];
  }

  const whole = rows.join("\n");
  if (estimateTokens(whole) <= TABLE_CHUNK_MAX_TOKENS) {
    return [tableSegments(block)];
  }

  const header = rows[0];
  const parts: string[][] = [];
  let current = [header];

  const flush = () => {
    if (current.length > 0) {
      parts.push(current);
      current = [header];
    }
  };

  for (const row of rows.slice(1)) {
    const candidate = [...current, row];
    if (
      current.length > 1 &&
      estimateTokens(candidate.join("\n")) > TABLE_CHUNK_MAX_TOKENS
    ) {
      flush();
    }

    const rowCandidate = [...current, row];
    if (estimateTokens(rowCandidate.join("\n")) > TABLE_CHUNK_MAX_TOKENS) {
      const headerAndSeparator = current.length > 1 ? current : [header];
      if (current.length > 1) {
        flush();
      }
      const repeatedHeader = headerAndSeparator[0];
      const availableTokens = Math.max(
        1,
        TABLE_CHUNK_MAX_TOKENS - estimateTokens(`${repeatedHeader}\n`)
      );
      const fragments = splitByWords(row, availableTokens);
      for (const fragment of fragments) {
        parts.push([repeatedHeader, fragment]);
      }
      current = [header];
    } else {
      current.push(row);
    }
  }

  if (current.length > 1 || parts.length === 0) {
    parts.push(current);
  }
  return parts.map((part) =>
    part.map((row, index) => ({
      text: index === 0 ? row : `\n${row}`,
      page: block.page,
    }))
  );
}

function mergeSmallFinalChunk(drafts: ChunkDraft[]): void {
  if (drafts.length < 2) {
    return;
  }

  const previous = drafts[drafts.length - 2];
  const final = drafts[drafts.length - 1];
  if (previous.type !== "text" || final.type !== "text") {
    return;
  }

  const finalUniqueContent = render(final.uniqueSegments).trim();
  if (!finalUniqueContent || estimateTokens(finalUniqueContent) >= CHUNK_MIN_TOKENS) {
    return;
  }

  const mergedSegments = appendSegmentsWithParagraphBreak(
    previous.segments,
    final.uniqueSegments
  );
  if (estimateTokens(render(mergedSegments)) > CHUNK_MAX_TOKENS) {
    return;
  }

  previous.segments = mergedSegments;
  previous.uniqueSegments = appendSegmentsWithParagraphBreak(
    previous.uniqueSegments,
    final.uniqueSegments
  );
  drafts.pop();
}

export function chunkBlocks(blocks: Block[]): Chunk[] {
  const drafts: ChunkDraft[] = [];
  let current: TextDraft | undefined;
  let previousTextDraft: TextDraft | undefined;

  const flushCurrent = () => {
    if (current && render(current.segments).trim()) {
      drafts.push(current);
      previousTextDraft = current;
    }
    current = undefined;
  };

  const finishTextRun = () => {
    flushCurrent();
    mergeSmallFinalChunk(drafts);
    previousTextDraft = undefined;
  };

  const startChunk = (unit: TextSegment) => {
    let overlap: TextSegment[] = [];
    if (previousTextDraft) {
      const availableTokens = Math.max(
        0,
        CHUNK_MAX_TOKENS - estimateTokens(`\n\n${unit.text}`)
      );
      overlap = makeOverlap(
        previousTextDraft,
        Math.min(CHUNK_OVERLAP_TOKENS, availableTokens)
      );
    }
    current = {
      type: "text",
      segments: overlap,
      uniqueSegments: [],
    };
    current = addTextUnit(current, unit);
  };

  for (const block of blocks) {
    if (block.type === "table") {
      finishTextRun();
      for (const segments of splitTable(block)) {
        drafts.push({ type: "table", segments });
      }
      previousTextDraft = undefined;
      continue;
    }

    const paragraphs = block.text
      .split(/\n[ \t]*\n+/u)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);

    for (const paragraph of paragraphs) {
      const units = splitOversizedParagraph(paragraph, block.page);
      for (const unit of units) {
        if (!current) {
          startChunk(unit);
          continue;
        }

        const candidate = appendWithParagraphBreak(current.segments, unit);
        if (estimateTokens(render(candidate)) > CHUNK_TARGET_TOKENS) {
          flushCurrent();
          startChunk(unit);
        } else {
          current = addTextUnit(current, unit);
        }
      }
    }
  }

  finishTextRun();

  const chunks: Chunk[] = [];
  for (const draft of drafts) {
    const chunk = makeChunk(chunks.length, draft.type, draft.segments);
    if (chunk) {
      chunks.push(chunk);
    }
  }

  if (chunks.length > MAX_CHUNKS_PER_DOCUMENT) {
    throw new IngestionError(
      `Document is too large (max ${MAX_CHUNKS_PER_DOCUMENT} chunks)`
    );
  }
  return chunks;
}
