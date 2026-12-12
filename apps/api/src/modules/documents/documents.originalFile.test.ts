import assert from "node:assert/strict";
import express from "express";
import helmet from "helmet";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import { HTTP_STATUS } from "../../config/constants";
import { errorHandler } from "../../middleware/error";
import { validate } from "../../middleware/validate";
import type { DocumentFileRow } from "./documents.repository";
import { createOriginalFileController } from "./documents.controller";
import type { OriginalFileDependencies } from "./documents.service";
import { documentIdParamSchema, originalQuerySchema } from "./documents.schema";
import { getOriginalFile } from "./documents.service";

const userA = "2eb8f884-c865-44ce-bf39-21ded735a492";
const userB = "a13c2550-4899-4c87-86d5-95eab1df1628";
const documentId = "a89757f5-4e31-45c5-8539-c841d881af27";
const originalBuffer = Buffer.from("original contents");

function documentFile(
  overrides: Partial<DocumentFileRow> = {}
): DocumentFileRow {
  return {
    filename: "file.txt",
    mime_type: "text/plain",
    storage_key: `${userA}/${documentId}.txt`,
    size_bytes: originalBuffer.length,
    ...overrides,
  };
}

async function withEndpoint(
  dependencies: OriginalFileDependencies,
  callback: (baseUrl: string) => Promise<void>,
  authenticated = true
): Promise<void> {
  const app = express();
  app.use(helmet());
  app.get(
    "/documents/:id/file",
    (req, res, next) => {
      if (!authenticated) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ error: "Not authenticated" });
        return;
      }
      req.user = { id: userA, email: "private@example.test" };
      next();
    },
    validate(documentIdParamSchema, "params"),
    validate(originalQuerySchema, "query"),
    createOriginalFileController(dependencies)
  );
  app.use(errorHandler);

  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

function endpointDependencies(
  row: DocumentFileRow | null,
  readFile: (storageKey: string) => Promise<Buffer> = async () =>
    originalBuffer
): OriginalFileDependencies {
  return {
    findDocumentFile: async (id, userId) => {
      assert.equal(id, documentId);
      assert.equal(userId, userA);
      return row;
    },
    readFile,
  };
}

test("documents are owner-scoped and another user's file looks missing", async () => {
  let queriedUserId = "";
  await assert.rejects(
    getOriginalFile(userB, documentId, false, {
      findDocumentFile: async (id, userId) => {
        assert.equal(id, documentId);
        queriedUserId = userId;
        return null;
      },
      readFile: async () => originalBuffer,
    }),
    (error: unknown) =>
      error instanceof Error &&
      "statusCode" in error &&
      error.statusCode === HTTP_STATUS.NOT_FOUND &&
      error.message === "Document not found"
  );
  assert.equal(queriedUserId, userB);
});

test("original files can be opened while processing or after failure", async () => {
  for (const status of ["processing", "failed"] as const) {
    const row = { ...documentFile(), status };
    const file = await getOriginalFile(userA, documentId, false, {
      findDocumentFile: async () => row,
      readFile: async () => originalBuffer,
    });
    assert.equal(file.buffer, originalBuffer);
    assert.equal(file.inline, true);
  }
});

test("a missing stored file returns the specific not-found error and logs only its code", async () => {
  const originalError = console.error;
  const logLines: string[] = [];
  console.error = (message?: unknown) => logLines.push(String(message));

  try {
    await assert.rejects(
      getOriginalFile(userA, documentId, false, {
        findDocumentFile: async () =>
          documentFile({
            filename: "private-name.txt",
            storage_key: "private-storage-key",
          }),
        readFile: async () => {
          const error = new Error("private file and key");
          Object.assign(error, { code: "ENOENT" });
          throw error;
        },
      }),
      (error: unknown) =>
        error instanceof Error &&
        "statusCode" in error &&
        error.statusCode === HTTP_STATUS.NOT_FOUND &&
        error.message === "The original file is no longer available"
    );
  } finally {
    console.error = originalError;
  }

  assert.deepEqual(logLines, ["Original file read failed (ENOENT)"]);
});

test("PDF responses are inline with the required security headers", async () => {
  await withEndpoint(
    endpointDependencies(
      documentFile({
        filename: "report.pdf",
        mime_type: "application/pdf",
        storage_key: `${userA}/${documentId}.pdf`,
      })
    ),
    async (baseUrl) => {
      const response = await fetch(`${baseUrl}/documents/${documentId}/file`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "application/pdf");
      assert.equal(response.headers.get("content-length"), String(originalBuffer.length));
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(
        response.headers.get("content-disposition"),
        `inline; filename="report.pdf"; filename*=UTF-8''report.pdf`
      );
      assert.equal(
        response.headers.get("content-security-policy"),
        "frame-ancestors 'self'"
      );
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal(response.headers.get("vary"), "Cookie");
      assert.equal(
        response.headers.get("cross-origin-resource-policy"),
        "same-origin"
      );
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), originalBuffer);
    }
  );
});

test("Markdown is served as plain text with nosniff and a restrictive policy", async () => {
  await withEndpoint(
    endpointDependencies(
      documentFile({
        filename: "notes.md",
        mime_type: "text/markdown",
        storage_key: `${userA}/${documentId}.md`,
      })
    ),
    async (baseUrl) => {
      const response = await fetch(`${baseUrl}/documents/${documentId}/file`);
      assert.equal(
        response.headers.get("content-type"),
        "text/plain; charset=utf-8"
      );
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(
        response.headers.get("content-security-policy"),
        "default-src 'none'; sandbox"
      );
      assert.equal(response.headers.get("content-disposition")?.startsWith("inline;"), true);
    }
  );
});

test("DOCX files and download requests are always attachments", async () => {
  const docx = documentFile({
    filename: "report.docx",
    mime_type:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    storage_key: `${userA}/${documentId}.docx`,
  });
  await withEndpoint(endpointDependencies(docx), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/documents/${documentId}/file`);
    assert.equal(response.headers.get("content-disposition")?.startsWith("attachment;"), true);
  });

  await withEndpoint(
    endpointDependencies(
      documentFile({
        filename: "report.pdf",
        mime_type: "application/pdf",
        storage_key: `${userA}/${documentId}.pdf`,
      })
    ),
    async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/documents/${documentId}/file?download=1`
      );
      assert.equal(response.headers.get("content-disposition")?.startsWith("attachment;"), true);
    }
  );
});

test("unsafe names are stripped from both Content-Disposition filename forms", async () => {
  await withEndpoint(
    endpointDependencies(
      documentFile({
        filename: '../weird"\r\nname\\file.txt',
        mime_type: "text/plain",
      })
    ),
    async (baseUrl) => {
      const response = await fetch(`${baseUrl}/documents/${documentId}/file`);
      const disposition = response.headers.get("content-disposition") ?? "";
      assert.equal(
        disposition,
        `inline; filename="..weirdnamefile.txt"; filename*=UTF-8''..weirdnamefile.txt`
      );
      assert.equal(/[\r\n\\/]/.test(disposition), false);
    }
  );
});

test("response MIME type is selected from stored MIME, not filename or query input", async () => {
  await withEndpoint(
    endpointDependencies(
      documentFile({
        filename: "payload.html",
        mime_type: "application/pdf",
      })
    ),
    async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/documents/${documentId}/file?content-type=text%2Fhtml`
      );
      assert.equal(response.headers.get("content-type"), "application/pdf");
    }
  );
});

test("unknown stored MIME types are forced to download as octet-stream", async () => {
  await withEndpoint(
    endpointDependencies(
      documentFile({
        filename: "payload.html",
        mime_type: "text/html",
      })
    ),
    async (baseUrl) => {
      const response = await fetch(`${baseUrl}/documents/${documentId}/file`);
      assert.equal(
        response.headers.get("content-type"),
        "application/octet-stream"
      );
      assert.equal(response.headers.get("content-disposition")?.startsWith("attachment;"), true);
    }
  );
});

test("malformed ids return 400 and unauthenticated requests return 401", async () => {
  await withEndpoint(endpointDependencies(documentFile()), async (baseUrl) => {
    const malformed = await fetch(`${baseUrl}/documents/not-a-uuid/file`);
    assert.equal(malformed.status, HTTP_STATUS.BAD_REQUEST);
  });

  await withEndpoint(
    endpointDependencies(documentFile()),
    async (baseUrl) => {
      const response = await fetch(`${baseUrl}/documents/${documentId}/file`);
      assert.equal(response.status, HTTP_STATUS.UNAUTHORIZED);
    },
    false
  );
});

test("download query parsing treats only 1 and true as true", () => {
  assert.equal(originalQuerySchema.parse({}).download, false);
  assert.equal(originalQuerySchema.parse({ download: "1" }).download, true);
  assert.equal(originalQuerySchema.parse({ download: "true" }).download, true);
  assert.equal(originalQuerySchema.parse({ download: "yes" }).download, false);
  assert.equal(
    originalQuerySchema.parse({ download: ["1", "true"] }).download,
    false
  );
});
