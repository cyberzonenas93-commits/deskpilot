import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryJsPath = path.join(packageRoot, "src/index.js");
const entryTypesPath = path.join(packageRoot, "src/index.d.ts");

assert.ok(fs.existsSync(entryJsPath), "Missing src/index.js");
assert.ok(fs.existsSync(entryTypesPath), "Missing src/index.d.ts");

const permissionsEngine = await import(pathToFileURL(entryJsPath).href);

assert.ok(permissionsEngine.permissionCapabilities.includes("screen"));
assert.ok(permissionsEngine.permissionStates.includes("blocked"));

const allowed = permissionsEngine.evaluatePermissions({ platform: "mac" });
const degraded = permissionsEngine.evaluatePermissions({
  platform: "windows",
  checks: { file_browser: false }
});
const blocked = permissionsEngine.evaluatePermissions({
  platform: "mac",
  checks: { screen: false }
});

assert.equal(allowed.state, "allowed");
assert.equal(degraded.state, "degraded");
assert.equal(blocked.state, "blocked");
assert.equal(allowed.fullAccessEnabledByDefault, true);
assert.equal(typeof blocked.notice.message, "string");

console.log("permissions-engine build check passed.");
