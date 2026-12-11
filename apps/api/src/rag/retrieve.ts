import { query, withTransaction } from "../db/pool";
import {
  HNSW_EF_SEARCH,
  MIN_VECTOR_SIMILARITY,
  RETRIEVAL_FINAL_K,
  RETRIEVAL_KEYWORD_CANDIDATES,
  RETRIEVAL_VECTOR_CANDIDATES,
  RRF_K,
} from "../config/constants";

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  filename: string;
  content: string;
  chunkType: "text" | "table";
  pageStart: number | null;
  pageEnd: number | null;
  vectorScore: number | null;
  fusedScore: number;
}

interface RetrievedChunkRow {
  chunk_id: string;
  document_id: string;
  filename: string;
  content: string;
  chunk_type: "text" | "table";
  page_start: number | null;
  page_end: number | null;
  vector_score: number | string | null;
}

export interface RetrievalDiagnostics {
  chunks: RetrievedChunk[];
  bestVectorScore: number | null;
  keywordMatchCount: number;
  gatePassed: boolean;
}

function mapRow(row: RetrievedChunkRow): RetrievedChunk {
  return {
    chunkId: row.chunk_id,
    documentId: row.document_id,
    filename: row.filename,
    content: row.content,
    chunkType: row.chunk_type,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    vectorScore:
      row.vector_score === null ? null : Number(row.vector_score),
    fusedScore: 0,
  };
}

export function fuseRankings(
  lists: ReadonlyArray<ReadonlyArray<RetrievedChunk>>
): RetrievedChunk[] {
  const fused = new Map<
    string,
    { chunk: RetrievedChunk; score: number; firstSeen: number }
  >();
  let nextFirstSeen = 0;

  for (const list of lists) {
    list.forEach((chunk, index) => {
      const contribution = 1 / (RRF_K + index + 1);
      const existing = fused.get(chunk.chunkId);
      if (existing) {
        existing.score += contribution;
        if (existing.chunk.vectorScore === null) {
          existing.chunk.vectorScore = chunk.vectorScore;
        }
        return;
      }

      fused.set(chunk.chunkId, {
        chunk: { ...chunk },
        score: contribution,
        firstSeen: nextFirstSeen,
      });
      nextFirstSeen += 1;
    });
  }

  return [...fused.values()]
    .sort(
      (left, right) =>
        right.score - left.score || left.firstSeen - right.firstSeen
    )
    .map(({ chunk, score }) => ({ ...chunk, fusedScore: score }));
}

async function findVectorCandidates(
  userId: string,
  queryEmbedding: number[]
): Promise<RetrievedChunk[]> {
  const embedding = `[${queryEmbedding.join(",")}]`;
  return withTransaction(async (client) => {
    await client.query(
      "SELECT set_config('hnsw.ef_search', $1, true)",
      [String(HNSW_EF_SEARCH)]
    );
    const result = await client.query<RetrievedChunkRow>(
      `SELECT c.id AS chunk_id, c.document_id, d.filename, c.content,
              c.chunk_type, c.page_start, c.page_end,
              1 - (c.embedding <=> $2::vector) AS vector_score
       FROM chunks c
       JOIN documents d ON d.id = c.document_id
       WHERE c.user_id = $1 AND d.user_id = $1
         AND d.is_active = TRUE AND d.status = 'ready'
       ORDER BY c.embedding <=> $2::vector
       LIMIT $3`,
      [userId, embedding, RETRIEVAL_VECTOR_CANDIDATES]
    );
    return result.rows.map(mapRow);
  });
}

async function findKeywordCandidates(
  userId: string,
  question: string
): Promise<RetrievedChunk[]> {
  const result = await query<RetrievedChunkRow>(
    `SELECT c.id AS chunk_id, c.document_id, d.filename, c.content,
            c.chunk_type, c.page_start, c.page_end, NULL AS vector_score
     FROM chunks c
     JOIN documents d ON d.id = c.document_id
     WHERE c.user_id = $1 AND d.user_id = $1
       AND d.is_active = TRUE AND d.status = 'ready'
       AND c.tsv @@ websearch_to_tsquery('english', $2)
     ORDER BY ts_rank(c.tsv, websearch_to_tsquery('english', $2)) DESC
     LIMIT $3`,
    [userId, question, RETRIEVAL_KEYWORD_CANDIDATES]
  );
  return result.rows.map(mapRow);
}

export async function retrieveChunksWithDiagnostics(
  userId: string,
  question: string,
  queryEmbedding: number[]
): Promise<RetrievalDiagnostics> {
  const [vectorCandidates, keywordCandidates] = await Promise.all([
    findVectorCandidates(userId, queryEmbedding),
    findKeywordCandidates(userId, question),
  ]);
  const bestVectorScore = vectorCandidates[0]?.vectorScore ?? null;
  const gatePassed =
    (bestVectorScore !== null &&
      bestVectorScore >= MIN_VECTOR_SIMILARITY) ||
    keywordCandidates.length > 0;

  if (!gatePassed) {
    return {
      chunks: [],
      bestVectorScore,
      keywordMatchCount: keywordCandidates.length,
      gatePassed: false,
    };
  }

  return {
    chunks: fuseRankings([vectorCandidates, keywordCandidates]).slice(
      0,
      RETRIEVAL_FINAL_K
    ),
    bestVectorScore,
    keywordMatchCount: keywordCandidates.length,
    gatePassed: true,
  };
}

export async function retrieveChunks(
  userId: string,
  question: string,
  queryEmbedding: number[]
): Promise<RetrievedChunk[]> {
  const result = await retrieveChunksWithDiagnostics(
    userId,
    question,
    queryEmbedding
  );
  return result.chunks;
}
