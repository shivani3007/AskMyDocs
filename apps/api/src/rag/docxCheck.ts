import { TextDecoder } from "node:util";
import {
  DOCX_MAX_ENTRIES,
  DOCX_MAX_UNCOMPRESSED_MB,
  HTTP_STATUS,
} from "../config/constants";
import { AppError } from "../utils/AppError";

/** ZIP local-file header signature. */
const ZIP_LOCAL_HEADER_SIGNATURE = 0x04034b50;
/** ZIP central-directory header signature. */
const ZIP_CENTRAL_HEADER_SIGNATURE = 0x02014b50;
/** ZIP end-of-central-directory signature. */
const ZIP_EOCD_SIGNATURE = 0x06054b50;
/** Width of a classic ZIP 16-bit field. */
const ZIP_UINT16_LENGTH = 2;
/** Width of a classic ZIP 32-bit field and signature. */
const ZIP_UINT32_LENGTH = 4;
/** Fixed size of an end-of-central-directory record. */
const ZIP_EOCD_FIXED_LENGTH = 22;
/** Maximum comment length permitted by the classic ZIP format. */
const ZIP_EOCD_MAX_COMMENT_LENGTH = 0xffff;
/** Number of trailing bytes scanned for the end-of-central-directory record. */
const ZIP_EOCD_SEARCH_LENGTH =
  ZIP_EOCD_FIXED_LENGTH + ZIP_EOCD_MAX_COMMENT_LENGTH;
/** Fixed size of a central-directory file header. */
const ZIP_CENTRAL_HEADER_LENGTH = 46;
/** Byte offsets of fields in the end-of-central-directory record. */
const ZIP_EOCD_OFFSETS = {
  diskNumber: 4,
  centralDirectoryDisk: 6,
  entriesOnDisk: 8,
  totalEntries: 10,
  centralDirectorySize: 12,
  centralDirectoryOffset: 16,
  commentLength: 20,
} as const;
/** Byte offsets of fields in a central-directory file header. */
const ZIP_CENTRAL_HEADER_OFFSETS = {
  generalPurposeFlags: 8,
  uncompressedSize: 24,
  filenameLength: 28,
  extraLength: 30,
  commentLength: 32,
} as const;
/** Classic ZIP sentinel indicating a ZIP64 16-bit value. */
const ZIP64_UINT16_SENTINEL = 0xffff;
/** Classic ZIP sentinel indicating a ZIP64 32-bit value. */
const ZIP64_UINT32_SENTINEL = 0xffffffff;
/** General-purpose flag bits indicating encrypted ZIP entries. */
const ZIP_ENCRYPTION_FLAGS = 0x2041;
/** Bytes per mebibyte for the declared uncompressed-size limit. */
const BYTES_PER_MEBIBYTE = 1024 * 1024;

const ZIP_TYPE_ERROR = "File content does not match its type";
const ZIP_TOO_LARGE_ERROR = "This file is too large or uses an unsupported format";
const ZIP_UNPACKED_TOO_LARGE_ERROR = "This file is too large when unpacked";
const OLD_OR_PROTECTED_ERROR =
  "This looks like an old .doc file or a password-protected file. Please save it as a regular .docx and upload it again.";
const MACRO_ERROR = "Macro-enabled files are not supported";

const OLE_SIGNATURE = Buffer.from("d0cf11e0a1b11ae1", "hex");
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

function hasRange(buffer: Buffer, offset: number, length: number): boolean {
  return (
    Number.isSafeInteger(offset) &&
    Number.isSafeInteger(length) &&
    offset >= 0 &&
    length >= 0 &&
    offset <= buffer.length - length
  );
}

function readUInt16LE(buffer: Buffer, offset: number): number {
  if (!hasRange(buffer, offset, ZIP_UINT16_LENGTH)) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
  }
  return buffer.readUInt16LE(offset);
}

function readUInt32LE(buffer: Buffer, offset: number): number {
  if (!hasRange(buffer, offset, ZIP_UINT32_LENGTH)) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
  }
  return buffer.readUInt32LE(offset);
}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const searchStart = Math.max(0, buffer.length - ZIP_EOCD_SEARCH_LENGTH);
  const lastPossibleOffset = buffer.length - ZIP_EOCD_FIXED_LENGTH;

  for (let offset = lastPossibleOffset; offset >= searchStart; offset -= 1) {
    if (!hasRange(buffer, offset, ZIP_EOCD_FIXED_LENGTH)) {
      continue;
    }
    if (readUInt32LE(buffer, offset) !== ZIP_EOCD_SIGNATURE) {
      continue;
    }

    const commentLength = readUInt16LE(
      buffer,
      offset + ZIP_EOCD_OFFSETS.commentLength
    );
    const recordLength = ZIP_EOCD_FIXED_LENGTH + commentLength;
    if (
      hasRange(buffer, offset, recordLength) &&
      offset + recordLength === buffer.length
    ) {
      return offset;
    }
  }

  throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
}

function checkZip64Markers(
  entriesOnDisk: number,
  totalEntries: number,
  centralDirectorySize: number,
  centralDirectoryOffset: number,
  diskNumber: number,
  centralDirectoryDisk: number
): void {
  if (
    entriesOnDisk === ZIP64_UINT16_SENTINEL ||
    totalEntries === ZIP64_UINT16_SENTINEL ||
    centralDirectorySize === ZIP64_UINT32_SENTINEL ||
    centralDirectoryOffset === ZIP64_UINT32_SENTINEL ||
    diskNumber === ZIP64_UINT16_SENTINEL ||
    centralDirectoryDisk === ZIP64_UINT16_SENTINEL
  ) {
    throw new AppError(
      HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      ZIP_TOO_LARGE_ERROR
    );
  }
}

export function inspectDocx(buffer: Buffer): void {
  if (
    !hasRange(buffer, 0, ZIP_UINT32_LENGTH) ||
    readUInt32LE(buffer, 0) !== ZIP_LOCAL_HEADER_SIGNATURE
  ) {
    if (
      hasRange(buffer, 0, OLE_SIGNATURE.length) &&
      buffer.subarray(0, OLE_SIGNATURE.length).equals(OLE_SIGNATURE)
    ) {
      throw new AppError(
        HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
        OLD_OR_PROTECTED_ERROR
      );
    }
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
  }

  const eocdOffset = findEndOfCentralDirectory(buffer);
  const diskNumber = readUInt16LE(
    buffer,
    eocdOffset + ZIP_EOCD_OFFSETS.diskNumber
  );
  const centralDirectoryDisk = readUInt16LE(
    buffer,
    eocdOffset + ZIP_EOCD_OFFSETS.centralDirectoryDisk
  );
  const entriesOnDisk = readUInt16LE(
    buffer,
    eocdOffset + ZIP_EOCD_OFFSETS.entriesOnDisk
  );
  const totalEntries = readUInt16LE(
    buffer,
    eocdOffset + ZIP_EOCD_OFFSETS.totalEntries
  );
  const centralDirectorySize = readUInt32LE(
    buffer,
    eocdOffset + ZIP_EOCD_OFFSETS.centralDirectorySize
  );
  const centralDirectoryOffset = readUInt32LE(
    buffer,
    eocdOffset + ZIP_EOCD_OFFSETS.centralDirectoryOffset
  );

  checkZip64Markers(
    entriesOnDisk,
    totalEntries,
    centralDirectorySize,
    centralDirectoryOffset,
    diskNumber,
    centralDirectoryDisk
  );

  if (
    diskNumber !== 0 ||
    centralDirectoryDisk !== 0 ||
    entriesOnDisk !== totalEntries ||
    totalEntries > DOCX_MAX_ENTRIES
  ) {
    throw new AppError(
      HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      totalEntries > DOCX_MAX_ENTRIES
        ? ZIP_UNPACKED_TOO_LARGE_ERROR
        : ZIP_TYPE_ERROR
    );
  }

  const centralDirectoryEnd = centralDirectoryOffset + centralDirectorySize;
  if (
    !Number.isSafeInteger(centralDirectoryEnd) ||
    centralDirectoryEnd > eocdOffset ||
    !hasRange(buffer, centralDirectoryOffset, centralDirectorySize)
  ) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
  }

  const entryNames = new Set<string>();
  const maximumUncompressedBytes =
    DOCX_MAX_UNCOMPRESSED_MB * BYTES_PER_MEBIBYTE;
  let totalUncompressedBytes = 0;
  let cursor = centralDirectoryOffset;

  for (let entryIndex = 0; entryIndex < totalEntries; entryIndex += 1) {
    if (
      cursor > centralDirectoryEnd - ZIP_CENTRAL_HEADER_LENGTH ||
      readUInt32LE(buffer, cursor) !== ZIP_CENTRAL_HEADER_SIGNATURE
    ) {
      throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
    }

    const generalPurposeFlags = readUInt16LE(
      buffer,
      cursor + ZIP_CENTRAL_HEADER_OFFSETS.generalPurposeFlags
    );
    if ((generalPurposeFlags & ZIP_ENCRYPTION_FLAGS) !== 0) {
      throw new AppError(
        HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
        OLD_OR_PROTECTED_ERROR
      );
    }

    const uncompressedSize = readUInt32LE(
      buffer,
      cursor + ZIP_CENTRAL_HEADER_OFFSETS.uncompressedSize
    );
    const filenameLength = readUInt16LE(
      buffer,
      cursor + ZIP_CENTRAL_HEADER_OFFSETS.filenameLength
    );
    const extraLength = readUInt16LE(
      buffer,
      cursor + ZIP_CENTRAL_HEADER_OFFSETS.extraLength
    );
    const commentLength = readUInt16LE(
      buffer,
      cursor + ZIP_CENTRAL_HEADER_OFFSETS.commentLength
    );
    const recordLength =
      ZIP_CENTRAL_HEADER_LENGTH +
      filenameLength +
      extraLength +
      commentLength;

    if (
      !hasRange(buffer, cursor, recordLength) ||
      cursor + recordLength > centralDirectoryEnd
    ) {
      throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
    }

    const filenameStart = cursor + ZIP_CENTRAL_HEADER_LENGTH;
    let filename: string;
    try {
      filename = utf8Decoder.decode(
        buffer.subarray(filenameStart, filenameStart + filenameLength)
      );
    } catch {
      throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
    }

    if (
      filename.startsWith("/") ||
      filename.startsWith("\\") ||
      filename.split(/[\\/]/u).includes("..")
    ) {
      throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
    }

    entryNames.add(filename);
    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > maximumUncompressedBytes) {
      throw new AppError(
        HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
        ZIP_UNPACKED_TOO_LARGE_ERROR
      );
    }

    cursor += recordLength;
  }

  if (cursor !== centralDirectoryEnd) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
  }
  if (
    !entryNames.has("[Content_Types].xml") ||
    !entryNames.has("word/document.xml")
  ) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, ZIP_TYPE_ERROR);
  }
  if (entryNames.has("word/vbaProject.bin")) {
    throw new AppError(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE, MACRO_ERROR);
  }
}
