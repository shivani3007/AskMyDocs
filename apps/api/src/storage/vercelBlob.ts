import {
  BlobNotFoundError,
  del,
  get,
  head,
  put,
} from "@vercel/blob";
import type { FileStorage } from "./types";

export function createVercelBlobStorage(): FileStorage {
  return {
    async save(key, data) {
      await put(key, data, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: false,
      });
    },

    async read(key) {
      const blob = await get(key, { access: "private", useCache: false });
      if (!blob) {
        throw new BlobNotFoundError();
      }

      return Buffer.from(await new Response(blob.stream).arrayBuffer());
    },

    async remove(key) {
      try {
        await del(key);
      } catch (error) {
        if (error instanceof BlobNotFoundError) {
          return;
        }
        throw error;
      }
    },

    async exists(key) {
      try {
        await head(key);
        return true;
      } catch (error) {
        if (error instanceof BlobNotFoundError) {
          return false;
        }
        throw error;
      }
    },
  };
}
