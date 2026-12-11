import assert from "node:assert/strict";
import test from "node:test";
import { RetrievedChunk, fuseRankings } from "./retrieve";

function chunk(chunkId: string): RetrievedChunk {
  return {
    chunkId,
    documentId: `document-${chunkId}`,
    filename: `${chunkId}.txt`,
    content: chunkId,
    chunkType: "text",
    pageStart: null,
    pageEnd: null,
    vectorScore: null,
    fusedScore: 0,
  };
}

test("RRF ranks a chunk found in both candidate lists above a single-list result", () => {
  const shared = chunk("shared");
  const vectorOnly = chunk("vector-only");
  const keywordOnly = chunk("keyword-only");

  const ranked = fuseRankings([
    [shared, vectorOnly],
    [shared, keywordOnly],
  ]);

  assert.equal(ranked[0]?.chunkId, "shared");
  assert.ok(
    (ranked[0]?.fusedScore ?? 0) > (ranked[1]?.fusedScore ?? Infinity)
  );
});

test("RRF preserves first-seen ordering for equal scores", () => {
  const first = chunk("first");
  const second = chunk("second");

  assert.deepEqual(
    fuseRankings([[first], [second]]).map(({ chunkId }) => chunkId),
    ["first", "second"]
  );
});
