import assert from "node:assert/strict";
import { test } from "node:test";
import { STORAGE_REMOVE_MAX_ATTEMPTS } from "../../config/constants";
import { deleteDocument } from "./documents.service";

test("deleteDocument resolves when storage cleanup keeps failing", async () => {
  const attemptedKeys: string[] = [];
  const logLines: unknown[][] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => {
    logLines.push(args);
  };

  try {
    await assert.doesNotReject(
      deleteDocument("user-id", "document-id", {
        deleteVersions: async (id, userId) => {
          assert.equal(id, "document-id");
          assert.equal(userId, "user-id");
          return {
            filename: "private-name.txt",
            documentIds: ["document-id"],
            storageKeys: ["user-id/document-id.txt"],
          };
        },
        removeFile: async (key) => {
          attemptedKeys.push(key);
          throw new Error("storage unavailable");
        },
        wait: async () => {},
      })
    );
  } finally {
    console.error = originalError;
  }

  assert.equal(attemptedKeys.length, STORAGE_REMOVE_MAX_ATTEMPTS);
  assert.deepEqual(
    attemptedKeys,
    Array(STORAGE_REMOVE_MAX_ATTEMPTS).fill("user-id/document-id.txt")
  );
  assert.equal(logLines.length, 1);
  const loggedFailure = JSON.parse(String(logLines[0]?.[0]));
  assert.deepEqual(loggedFailure, {
    count: 1,
    storageKeys: ["user-id/document-id.txt"],
  });
  assert.equal(JSON.stringify(loggedFailure).includes("private-name.txt"), false);
});
