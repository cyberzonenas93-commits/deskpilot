import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(packageRoot, "..");
const firebaseConfigPath = path.join(repoRoot, "firebase.json");
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf8"));

assert.ok(firebaseConfig.hosting, "Missing hosting config in firebase.json.");
assert.equal(firebaseConfig.hosting.public, "deskpilot/apps/web/dist");
assert.ok(Array.isArray(firebaseConfig.hosting.rewrites), "Hosting rewrites must be configured.");
assert.deepEqual(firebaseConfig.hosting.rewrites, [
  {
    source: "**",
    destination: "/index.html"
  }
]);
assert.ok(Array.isArray(firebaseConfig.hosting.predeploy), "Hosting predeploy must be configured.");
assert.ok(
  firebaseConfig.hosting.predeploy.includes("npm --prefix deskpilot/apps/web run build"),
  "Hosting predeploy must build the web app."
);
assert.ok(!("frameworksBackend" in firebaseConfig.hosting), "Hosting must not use framework auto-detection.");
assert.ok(!("source" in firebaseConfig.hosting), "Hosting must not use source-based framework hosting.");

const requiredPages = [
  "index.html",
  "404.html",
  "devices/index.html",
  "devices/front-desk-mac/index.html",
  "prompt/index.html",
  "session/index.html",
  "remote-control/index.html",
  "history/index.html",
  "feed/index.html"
];

for (const relativePath of requiredPages) {
  const filePath = path.join(packageRoot, "apps", "web", "dist", relativePath);
  assert.ok(fs.existsSync(filePath), `Missing hosting artifact: ${relativePath}`);
}

console.log("hosting sanity check passed.");
