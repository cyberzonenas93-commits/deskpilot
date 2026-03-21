import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requiredFiles = [
  "AGENTS.md",
  "docs/DESKPILOT_MEMORY.md",
  "docs/BUILD_LOG.md",
  "docs/IMPLEMENTATION_QUEUE.md",
  "docs/PHASE_PLAN.md",
  "docs/FIREBASE_SCHEMA.md"
];

const missing = [];
const empty = [];

for (const relativePath of requiredFiles) {
  const fullPath = path.join(rootDir, relativePath);

  if (!fs.existsSync(fullPath)) {
    missing.push(relativePath);
    continue;
  }

  const content = fs.readFileSync(fullPath, "utf8").trim();
  if (!content) {
    empty.push(relativePath);
  }
}

if (missing.length || empty.length) {
  if (missing.length) {
    console.error(`Missing memory files: ${missing.join(", ")}`);
  }

  if (empty.length) {
    console.error(`Empty memory files: ${empty.join(", ")}`);
  }

  process.exit(1);
}

console.log(`Memory check passed for ${requiredFiles.length} files.`);
