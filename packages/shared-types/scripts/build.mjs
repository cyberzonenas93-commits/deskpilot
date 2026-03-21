import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryJsPath = path.join(packageRoot, "src/index.js");
const entryTypesPath = path.join(packageRoot, "src/index.d.ts");

assert.ok(fs.existsSync(entryJsPath), "Missing src/index.js");
assert.ok(fs.existsSync(entryTypesPath), "Missing src/index.d.ts");

const sharedTypes = await import(pathToFileURL(entryJsPath).href);

assert.ok(sharedTypes.devicePlatforms.includes("web"), "devicePlatforms should include web");
assert.ok(sharedTypes.queueItemStatuses.includes("queued"), "queueItemStatuses should include queued");
assert.ok(sharedTypes.sessionStatuses.includes("active"), "sessionStatuses should include active");
assert.ok(sharedTypes.uploadStatuses.includes("available"), "uploadStatuses should include available");

const sample = sharedTypes.createPlainEnglishResult({
  kind: "success",
  title: "Ready",
  message: "Shared types loaded."
});

assert.equal(sample.kind, "success");
assert.equal(sample.title, "Ready");
assert.equal(sample.message, "Shared types loaded.");
assert.equal(sample.nextStep, null);
assert.deepEqual(sample.details, []);

console.log("shared-types build check passed.");
