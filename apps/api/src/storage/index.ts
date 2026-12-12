import { createDiskStorage } from "./disk";
import { createVercelBlobStorage } from "./vercelBlob";

export const isVercelBlobEnabled = process.env.VERCEL === "1";
export const storage = isVercelBlobEnabled
  ? createVercelBlobStorage()
  : createDiskStorage();
