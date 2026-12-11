import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createDiskStorage } from "./disk";

const storage = createDiskStorage();

test("removing a missing storage key succeeds", async () => {
  await assert.doesNotReject(storage.remove(`${randomUUID()}/missing-file.txt`));
});

test("removing a key outside the storage directory is rejected", async () => {
  await assert.rejects(
    storage.remove("../outside.txt"),
    /outside the storage directory/
  );
});
