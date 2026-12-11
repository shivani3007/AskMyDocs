import mammoth from "mammoth";
import { HTMLElement, Node, parse, TextNode } from "node-html-parser";
import { DOCX_MAX_TEXT_CHARS } from "../config/constants";
import { IngestionError } from "./errors";
import { inspectDocx } from "./docxCheck";
import { Block, ParsedDocument } from "./types";

const DOCX_READ_ERROR =
  "Could not read this Word document (it may be corrupted)";
const EMPTY_TEXT_ERROR = "The file contains no readable text";
const TOO_MUCH_TEXT_ERROR =
  "Document is too large (max about 5 million characters)";
/** Number of spaces added to each nested list level. */
const DOCX_LIST_INDENT_SPACES = 2;
const BLOCK_LEVEL_TAGS = new Set([
  "blockquote",
  "div",
  "li",
  "ol",
  "p",
  "section",
  "table",
  "td",
  "th",
  "tr",
  "ul",
]);

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

function tagName(element: HTMLElement): string {
  return element.tagName.toLowerCase();
}

function flattenNodeText(node: Node): string {
  if (node instanceof TextNode) {
    return node.text;
  }
  if (!(node instanceof HTMLElement)) {
    return "";
  }
  if (tagName(node) === "br") {
    return " ";
  }

  const parts = node.childNodes.map(flattenNodeText);
  return parts.join(BLOCK_LEVEL_TAGS.has(tagName(node)) ? " " : "");
}

function listItemText(item: HTMLElement): string {
  function collect(node: Node): string {
    if (node instanceof TextNode) {
      return node.text;
    }
    if (!(node instanceof HTMLElement)) {
      return "";
    }
    const name = tagName(node);
    if (name === "ul" || name === "ol") {
      return "";
    }
    return node.childNodes
      .map(collect)
      .join(BLOCK_LEVEL_TAGS.has(name) ? " " : "");
  }

  return normalizeWhitespace(collect(item));
}

function directListItems(list: HTMLElement): HTMLElement[] {
  const items: HTMLElement[] = [];

  function visit(element: HTMLElement): void {
    for (const child of element.childNodes) {
      if (!(child instanceof HTMLElement)) {
        continue;
      }
      const name = tagName(child);
      if (name === "li") {
        items.push(child);
      } else if (name !== "ul" && name !== "ol") {
        visit(child);
      }
    }
  }

  visit(list);
  return items;
}

function nestedLists(item: HTMLElement): HTMLElement[] {
  const lists: HTMLElement[] = [];

  function visit(element: HTMLElement): void {
    for (const child of element.childNodes) {
      if (!(child instanceof HTMLElement)) {
        continue;
      }
      const name = tagName(child);
      if (name === "ul" || name === "ol") {
        lists.push(child);
      } else {
        visit(child);
      }
    }
  }

  visit(item);
  return lists;
}

function listBlocks(list: HTMLElement, depth: number, blocks: Block[]): void {
  const name = tagName(list);
  const listItems = directListItems(list);
  listItems.forEach((item, index) => {
    const text = listItemText(item);
    if (text) {
      const indent = " ".repeat(depth * DOCX_LIST_INDENT_SPACES);
      const marker = name === "ol" ? `${index + 1}. ` : "- ";
      blocks.push({ type: "text", text: `${indent}${marker}${text}`, page: null });
    }
    for (const nestedList of nestedLists(item)) {
      listBlocks(nestedList, depth + 1, blocks);
    }
  });
}

function directTableRows(table: HTMLElement): HTMLElement[] {
  const rows: HTMLElement[] = [];

  function visit(element: HTMLElement): void {
    for (const child of element.childNodes) {
      if (!(child instanceof HTMLElement)) {
        continue;
      }
      const name = tagName(child);
      if (name === "tr") {
        rows.push(child);
      } else if (name !== "table") {
        visit(child);
      }
    }
  }

  visit(table);
  return rows;
}

function directCells(row: HTMLElement): HTMLElement[] {
  const cells: HTMLElement[] = [];

  function visit(element: HTMLElement): void {
    for (const child of element.childNodes) {
      if (!(child instanceof HTMLElement)) {
        continue;
      }
      const name = tagName(child);
      if (name === "td" || name === "th") {
        cells.push(child);
      } else if (name !== "table") {
        visit(child);
      }
    }
  }

  visit(row);
  return cells;
}

function tableBlock(table: HTMLElement): Block | null {
  const rows = directTableRows(table)
    .map((row) =>
      directCells(row).map((cell) =>
        normalizeWhitespace(flattenNodeText(cell)).replace(/\|/gu, "/")
      )
    )
    .filter((cells) => cells.some(Boolean))
    .map((cells) => cells.join(" | "));

  if (rows.length === 0) {
    return null;
  }
  return { type: "table", text: rows.join("\n"), page: null };
}

export function htmlToBlocks(html: string): Block[] {
  const root = parse(html, {
    blockTextElements: {
      script: true,
      noscript: true,
      style: true,
      textarea: true,
      title: true,
      iframe: true,
      xmp: true,
      noembed: true,
      noframes: true,
    },
  });
  const blocks: Block[] = [];

  function visit(node: Node): void {
    if (node instanceof TextNode) {
      const text = normalizeWhitespace(node.text);
      if (text) {
        blocks.push({ type: "text", text, page: null });
      }
      return;
    }
    if (!(node instanceof HTMLElement)) {
      return;
    }

    const name = tagName(node);
    if (/^h[1-6]$/u.test(name) || name === "p" || name === "pre" || name === "code") {
      const text = normalizeWhitespace(flattenNodeText(node));
      if (text) {
        blocks.push({ type: "text", text, page: null });
      }
      return;
    }
    if (name === "ul" || name === "ol") {
      listBlocks(node, 0, blocks);
      return;
    }
    if (name === "table") {
      const block = tableBlock(node);
      if (block) {
        blocks.push(block);
      }
      return;
    }

    for (const child of node.childNodes) {
      visit(child);
    }
  }

  for (const child of root.childNodes) {
    visit(child);
  }
  return blocks;
}

export async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  try {
    inspectDocx(buffer);
  } catch {
    throw new IngestionError(DOCX_READ_ERROR);
  }

  let html: string;
  try {
    const result = await mammoth.convertToHtml(
      { buffer },
      {
        convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
      }
    );
    html = result.value;
  } catch {
    throw new IngestionError(DOCX_READ_ERROR);
  }

  if (html.length > DOCX_MAX_TEXT_CHARS) {
    throw new IngestionError(TOO_MUCH_TEXT_ERROR);
  }

  let blocks: Block[];
  try {
    blocks = htmlToBlocks(html);
  } catch {
    throw new IngestionError(DOCX_READ_ERROR);
  }
  if (blocks.length === 0) {
    throw new IngestionError(EMPTY_TEXT_ERROR);
  }

  return { pageCount: null, blocks };
}
