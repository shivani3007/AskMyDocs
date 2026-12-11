export interface Block {
  type: "text" | "table";
  text: string;
  page: number | null;
}

export interface ParsedDocument {
  pageCount: number | null;
  blocks: Block[];
}

export interface Chunk {
  index: number;
  content: string;
  type: "text" | "table";
  pageStart: number | null;
  pageEnd: number | null;
  tokenCount: number;
}
