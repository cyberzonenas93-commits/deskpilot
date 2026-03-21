import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(rootDir, "..");

const requiredRepoFiles = [
  ".firebaserc",
  "firebase.json",
  "firestore.rules",
  "firestore.indexes.json",
  "storage.rules"
];

const requiredMonorepoPaths = [
  "AGENTS.md",
  "package.json",
  "apps/web/package.json",
  "apps/desktop-mac/package.json",
  "apps/desktop-windows/package.json",
  "packages/shared-types/package.json",
  "packages/protocol/package.json",
  "packages/permissions-engine/package.json",
  "packages/agent-sdk/package.json",
  "packages/ui/package.json",
  "packages/sync-engine/package.json",
  "services/signaling/package.json",
  "docs/DESKPILOT_MEMORY.md",
  "docs/BUILD_LOG.md",
  "docs/IMPLEMENTATION_QUEUE.md",
  "docs/PHASE_PLAN.md",
  "docs/FIREBASE_SCHEMA.md",
  "scripts/check-memory.mjs",
  "scripts/validate-queue.mjs",
  "scripts/select-next-task.mjs",
  "scripts/verify-scaffold.mjs",
  "scripts/require-implementation.mjs"
];

for (const relativePath of requiredRepoFiles) {
  const fullPath = path.join(repoRoot, relativePath);
  if (!fs.existsSync(fullPath)) {
    console.error(`Missing repo file: ${relativePath}`);
    process.exit(1);
  }
}

for (const relativePath of requiredMonorepoPaths) {
  const fullPath = path.join(rootDir, relativePath);
  if (!fs.existsSync(fullPath)) {
    console.error(`Missing scaffold path: ${relativePath}`);
    process.exit(1);
  }
}

const taskDir = path.join(rootDir, "docs/tasks");
const taskFiles = fs.readdirSync(taskDir).filter((entry) => entry.endsWith(".md"));

if (taskFiles.length < 20) {
  console.error(`Expected at least 20 task files, found ${taskFiles.length}.`);
  process.exit(1);
}

console.log(`Scaffold verification passed with ${taskFiles.length} task files.`);
