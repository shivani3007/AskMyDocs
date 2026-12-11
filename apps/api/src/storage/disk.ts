import { promises as fs } from "fs";
import path from "path";
import { env } from "../config/env";
import { FileStorage } from "./types";

const storageRoot = path.resolve(env.STORAGE_DIR);

function resolveStoragePath(key: string): string {
  const normalizedKey = key.replace(/\\/g, path.sep);
  const resolvedPath = path.resolve(storageRoot, normalizedKey);
  const relativePath = path.relative(storageRoot, resolvedPath);

  if (
    path.isAbsolute(key) ||
    path.win32.isAbsolute(key) ||
    relativePath === "" ||
    relativePath === ".." ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error("Storage key resolves outside the storage directory");
  }

  return resolvedPath;
}

export function createDiskStorage(): FileStorage {
  return {
    async save(key, data) {
      const filePath = resolveStoragePath(key);
      await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
      await fs.writeFile(filePath, data, { flag: "wx", mode: 0o600 });
    },

    async read(key) {
      return fs.readFile(resolveStoragePath(key));
    },

    async remove(key) {
      try {
        await fs.rm(resolveStoragePath(key));
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          return;
        }
        throw error;
      }
    },

    async exists(key) {
      try {
        await fs.access(resolveStoragePath(key));
        return true;
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          return false;
        }
        throw error;
      }
    },

    getPath(key) {
      return resolveStoragePath(key);
    },
  };
}
