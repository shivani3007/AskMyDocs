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
            deletedConversationCount: 0,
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

test("deleteDocument returns only the count of conversations citing its file versions", async () => {
  const documents = [
    { id: "old-version", userId: "user-id", filename: "report.txt" },
    { id: "active-version", userId: "user-id", filename: "report.txt" },
    { id: "other-file", userId: "user-id", filename: "notes.txt" },
    { id: "foreign-file", userId: "other-user", filename: "report.txt" },
  ];
  let conversations = [
    { id: "citing-old", userId: "user-id", documentIds: ["old-version"] },
    { id: "citing-other", userId: "user-id", documentIds: ["other-file"] },
    { id: "foreign-user", userId: "other-user", documentIds: ["old-version"] },
  ];
  const originalInfo = console.info;
  console.info = () => {};
  let deletedConversationCount: number;
  try {
    deletedConversationCount = await deleteDocument(
      "user-id",
      "active-version",
      {
        deleteVersions: async (id, userId) => {
          const target = documents.find(
            (document) =>
              document.id === id && document.userId === userId
          );
          assert.ok(target);
          const matchingDocumentIds = documents
            .filter(
              (document) =>
                document.userId === userId &&
                document.filename === target.filename
            )
            .map(({ id: documentId }) => documentId);
          const removedConversationIds = conversations
            .filter(
              (conversation) =>
                conversation.userId === userId &&
                conversation.documentIds.some((documentId) =>
                  matchingDocumentIds.includes(documentId)
                )
            )
            .map(({ id: conversationId }) => conversationId);
          conversations = conversations.filter(
            ({ id: conversationId }) =>
              !removedConversationIds.includes(conversationId)
          );
          return {
            filename: target.filename,
            documentIds: matchingDocumentIds,
            storageKeys: [],
            deletedConversationCount: removedConversationIds.length,
          };
        },
        removeFile: async () => {},
        wait: async () => {},
      }
    );
  } finally {
    console.info = originalInfo;
  }

  assert.equal(deletedConversationCount, 1);
  assert.deepEqual(
    conversations.map(({ id }) => id),
    ["citing-other", "foreign-user"]
  );
});
