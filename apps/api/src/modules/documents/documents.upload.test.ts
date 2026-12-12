import assert from "node:assert/strict";
import { test } from "node:test";
import { isOwnedBlobStorageKey } from "./documents.service";

const userId = "2eb8f884-c865-44ce-bf39-21ded735a492";
const documentId = "a89757f5-4e31-45c5-8539-c841d881af27";

test("Vercel Blob upload keys are limited to the owning user and allowed files", () => {
  assert.equal(
    isOwnedBlobStorageKey(userId, `${userId}/${documentId}.pdf`),
    true
  );
  assert.equal(
    isOwnedBlobStorageKey(
      userId,
      `a13c2550-4899-4c87-86d5-95eab1df1628/${documentId}.pdf`
    ),
    false
  );
  assert.equal(
    isOwnedBlobStorageKey(userId, `${userId}/../${documentId}.pdf`),
    false
  );
  assert.equal(
    isOwnedBlobStorageKey(userId, `${userId}/${documentId}.exe`),
    false
  );
});
