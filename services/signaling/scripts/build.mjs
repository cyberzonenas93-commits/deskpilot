import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryJsPath = path.join(packageRoot, "src/index.js");
const entryTypesPath = path.join(packageRoot, "src/index.d.ts");
const serverEntryPath = path.join(packageRoot, "src/server.mjs");

assert.ok(fs.existsSync(entryJsPath), "Missing src/index.js");
assert.ok(fs.existsSync(entryTypesPath), "Missing src/index.d.ts");
assert.ok(fs.existsSync(serverEntryPath), "Missing src/server.mjs");

const { createSignalingService } = await import(pathToFileURL(entryJsPath).href);
const service = createSignalingService();

assert.equal(service.health().ok, true);
assert.equal(service.joinSession({
  authenticatedAccountId: null,
  accountId: "acct-1",
  deviceId: "device-1",
  sessionId: "session-1"
}).statusCode, 401);

console.log("signaling build check passed.");
