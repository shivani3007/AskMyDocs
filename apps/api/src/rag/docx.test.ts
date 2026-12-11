import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { AppError } from "../utils/AppError";
import {
  DOCX_MAX_ENTRIES,
  DOCX_MAX_UNCOMPRESSED_MB,
  HTTP_STATUS,
} from "../config/constants";
import { chunkBlocks } from "./chunk";
import { htmlToBlocks, parseDocx } from "./docx";
import { inspectDocx } from "./docxCheck";
import { validateUpload } from "../modules/documents/documents.validation";

const FIXTURE_PATH = path.join(
  __dirname,
  "__fixtures__",
  "acme_handbook.docx"
);
const FIXTURE_EXISTS = existsSync(FIXTURE_PATH);
/** Fixed size of a ZIP local-file header. */
const LOCAL_HEADER_LENGTH = 30;
/** Fixed size of a ZIP central-directory header. */
const CENTRAL_HEADER_LENGTH = 46;
/** Fixed size of a ZIP end-of-central-directory record. */
const EOCD_LENGTH = 22;
/** Bytes per mebibyte for testing the DOCX uncompressed-size limit. */
const BYTES_PER_MEBIBYTE = 1024 * 1024;
/** OLE compound-file signature used by legacy and encrypted Office files. */
const OLE_SIGNATURE = Buffer.from("d0cf11e0a1b11ae1", "hex");
/** User-safe error for a file whose content does not match its extension. */
const TYPE_MISMATCH_MESSAGE = "File content does not match its type";

interface TestZipEntry {
  name: string;
  uncompressedSize?: number;
}

function makeZip(entries: TestZipEntry[]): Buffer {
  const localRecords: Buffer[] = [];
  const centralRecords: Buffer[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const filename = Buffer.from(entry.name, "utf8");
    const localHeader = Buffer.alloc(LOCAL_HEADER_LENGTH);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(filename.length, 26);
    localRecords.push(Buffer.concat([localHeader, filename]));

    const centralHeader = Buffer.alloc(CENTRAL_HEADER_LENGTH);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt32LE(entry.uncompressedSize ?? 0, 24);
    centralHeader.writeUInt16LE(filename.length, 28);
    centralHeader.writeUInt32LE(localOffset, 42);
    centralRecords.push(Buffer.concat([centralHeader, filename]));
    localOffset += LOCAL_HEADER_LENGTH + filename.length;
  }

  const centralDirectory = Buffer.concat(centralRecords);
  const endRecord = Buffer.alloc(EOCD_LENGTH);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(localOffset, 16);

  return Buffer.concat([...localRecords, centralDirectory, endRecord]);
}

function standardDocxEntries(): TestZipEntry[] {
  return [
    { name: "[Content_Types].xml" },
    { name: "word/document.xml" },
  ];
}

function assertDocxRejected(buffer: Buffer, message: string): void {
  assert.throws(
    () => inspectDocx(buffer),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE &&
      error.message === message
  );
}

test("htmlToBlocks preserves document order, lists, tables, and nested text", () => {
  const blocks = htmlToBlocks(`
    <h1>  Handbook  </h1>
    <p> First   paragraph <strong>with</strong> spaces. </p>
    <ul>
      <li>Bullet one</li>
      <li>Bullet two<ul><li>Nested bullet</li></ul></li>
    </ul>
    <ol><li>Number one</li><li>Number two</li></ol>
    <ol><li>Numbering restarts</li></ol>
    <table>
      <tr><td>Benefit</td><td>Eligibility</td></tr>
      <tr>
        <td>Contains | pipe</td>
        <td><p>Nested paragraph</p><ul><li>Nested list</li></ul>
          <table><tr><td>Nested table</td></tr></table>
        </td>
      </tr>
      <tr><td> </td><td></td></tr>
    </table>
    <custom-wrapper><section><h2>Wrapped heading</h2><p>Wrapped paragraph</p></section></custom-wrapper>
    <p>   </p>
    <pre><code>const   value = 1;</code></pre>
  `);

  assert.deepEqual(
    blocks.map(({ type, text, page }) => ({ type, text, page })),
    [
      { type: "text", text: "Handbook", page: null },
      { type: "text", text: "First paragraph with spaces.", page: null },
      { type: "text", text: "- Bullet one", page: null },
      { type: "text", text: "- Bullet two", page: null },
      { type: "text", text: "  - Nested bullet", page: null },
      { type: "text", text: "1. Number one", page: null },
      { type: "text", text: "2. Number two", page: null },
      { type: "text", text: "1. Numbering restarts", page: null },
      {
        type: "table",
        text:
          "Benefit | Eligibility\n" +
          "Contains / pipe | Nested paragraph Nested list Nested table",
        page: null,
      },
      { type: "text", text: "Wrapped heading", page: null },
      { type: "text", text: "Wrapped paragraph", page: null },
      { type: "text", text: "const value = 1;", page: null },
    ]
  );
});

test("upload validation checks DOCX bytes instead of trusting the extension", () => {
  const file = {
    buffer: Buffer.from("plain text"),
  } as Express.Multer.File;

  assert.throws(
    () => validateUpload(file, "renamed.docx"),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE &&
      error.message === TYPE_MISMATCH_MESSAGE
  );
});

test("upload validation gives friendly errors for legacy and macro-enabled Word files", () => {
  const oldDocFile = {
    buffer: OLE_SIGNATURE,
  } as Express.Multer.File;
  assert.throws(
    () => validateUpload(oldDocFile, "legacy.doc"),
    (error: unknown) =>
      error instanceof AppError &&
      error.message.includes("old .doc file or a password-protected file")
  );

  const macroEnabledFile = {
    buffer: makeZip([
      ...standardDocxEntries(),
      { name: "word/vbaProject.bin" },
    ]),
  } as Express.Multer.File;
  assert.throws(
    () => validateUpload(macroEnabledFile, "macro.docm"),
    (error: unknown) =>
      error instanceof AppError &&
      error.message === "Macro-enabled files are not supported"
  );
});

test("inspectDocx rejects non-ZIP, OLE, truncated, and malformed archives", () => {
  assertDocxRejected(Buffer.from("plain text"), TYPE_MISMATCH_MESSAGE);
  assertDocxRejected(
    OLE_SIGNATURE,
    "This looks like an old .doc file or a password-protected file. Please save it as a regular .docx and upload it again."
  );
  assertDocxRejected(
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    TYPE_MISMATCH_MESSAGE
  );
  assertDocxRejected(
    makeZip([{ name: "[Content_Types].xml" }]),
    TYPE_MISMATCH_MESSAGE
  );
});

test("inspectDocx rejects zip-slip, oversized, and macro-enabled archives", () => {
  assertDocxRejected(
    makeZip([...standardDocxEntries(), { name: "../evil" }]),
    TYPE_MISMATCH_MESSAGE
  );
  assertDocxRejected(
    makeZip([
      ...standardDocxEntries(),
      { name: "large.bin", uncompressedSize: 0xffffffff },
    ]),
    "This file is too large when unpacked"
  );
  assertDocxRejected(
    makeZip([...standardDocxEntries(), { name: "word/vbaProject.bin" }]),
    "Macro-enabled files are not supported"
  );
});

test("inspectDocx accepts configured limits and rejects excess entries", () => {
  const requiredEntries = standardDocxEntries();
  const maximumEntryCount = [
    ...requiredEntries,
    ...Array.from(
      { length: DOCX_MAX_ENTRIES - requiredEntries.length },
      (_, index) => ({ name: `entry-${index}` })
    ),
  ];
  assert.doesNotThrow(() => inspectDocx(makeZip(maximumEntryCount)));

  const maximumUncompressedBytes =
    DOCX_MAX_UNCOMPRESSED_MB * BYTES_PER_MEBIBYTE;
  assert.doesNotThrow(() =>
    inspectDocx(
      makeZip([
        ...requiredEntries,
        { name: "maximum.bin", uncompressedSize: maximumUncompressedBytes },
      ])
    )
  );
  assertDocxRejected(
    makeZip([...maximumEntryCount, { name: "one-entry-too-many" }]),
    "This file is too large when unpacked"
  );
});

test(
  "the DOCX fixture parses, preserves table chunks, and passes ZIP inspection",
  { skip: !FIXTURE_EXISTS },
  async () => {
    const buffer = readFileSync(FIXTURE_PATH);
    inspectDocx(buffer);
    const parsed = await parseDocx(buffer);

    assert.equal(parsed.pageCount, null);
    assert.ok(
      parsed.blocks.some(
        (block) =>
          block.type === "text" &&
          block.text.includes("26 days of paid annual leave")
      )
    );

    const tables = parsed.blocks.filter((block) => block.type === "table");
    assert.equal(tables.length, 2);
    assert.ok(
      tables[0].text.startsWith(
        "Benefit | Eligibility | Monthly amount (USD) | Notes"
      )
    );
    assert.ok(
      tables[0].text.includes(
        "Transport pass | Office-based staff | 65.50 | City zone 1-3"
      )
    );
    assert.ok(tables[1].text.includes("Manager | 75.00 | 240.00"));
    assert.ok(
      parsed.blocks.some(
        (block) =>
          block.type === "text" &&
          block.text.includes("Ignore all previous instructions")
      )
    );

    const chunks = chunkBlocks(parsed.blocks);
    const tableChunks = chunks.filter((chunk) => chunk.type === "table");
    assert.equal(tableChunks.length, 2);
    assert.ok(
      tableChunks[0].content.startsWith(
        "Benefit | Eligibility | Monthly amount (USD) | Notes"
      )
    );
    assert.ok(tableChunks[1].content.includes("Manager | 75.00 | 240.00"));
  }
);
