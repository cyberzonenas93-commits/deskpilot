import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const queuePath = path.join(rootDir, "docs/IMPLEMENTATION_QUEUE.md");
const validStatuses = new Set(["pending", "in_progress", "done", "blocked"]);

function readQueueRows() {
  const lines = fs.readFileSync(queuePath, "utf8").split("\n");

  return lines
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()))
    .filter((cells) => cells.length === 7)
    .filter((cells) => cells[0] !== "Order" && cells[0] !== "---");
}

const rows = readQueueRows().map((cells) => ({
  order: cells[0],
  slug: cells[1],
  phase: cells[2],
  dependsOn: cells[3],
  status: cells[4],
  taskDoc: cells[5],
  plannedFiles: cells[6]
}));

if (rows.length < 20) {
  console.error(`Expected at least 20 tasks, found ${rows.length}.`);
  process.exit(1);
}

const seenOrders = new Set();
const seenSlugs = new Set();

for (const row of rows) {
  if (seenOrders.has(row.order)) {
    console.error(`Duplicate queue order: ${row.order}`);
    process.exit(1);
  }

  if (seenSlugs.has(row.slug)) {
    console.error(`Duplicate queue slug: ${row.slug}`);
    process.exit(1);
  }

  if (!validStatuses.has(row.status)) {
    console.error(`Invalid status for ${row.slug}: ${row.status}`);
    process.exit(1);
  }

  const taskPath = path.join(rootDir, row.taskDoc);
  if (!fs.existsSync(taskPath)) {
    console.error(`Missing task file for ${row.slug}: ${row.taskDoc}`);
    process.exit(1);
  }

  seenOrders.add(row.order);
  seenSlugs.add(row.slug);
}

for (const row of rows) {
  if (row.dependsOn === "-") {
    continue;
  }

  const dependencies = row.dependsOn.split(",").map((entry) => entry.trim()).filter(Boolean);

  for (const dependency of dependencies) {
    if (!seenSlugs.has(dependency)) {
      console.error(`Unknown dependency "${dependency}" in ${row.slug}`);
      process.exit(1);
    }
  }
}

console.log(`Queue validation passed for ${rows.length} tasks.`);
