import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const queuePath = path.join(rootDir, "docs/IMPLEMENTATION_QUEUE.md");

function readQueueRows() {
  const lines = fs.readFileSync(queuePath, "utf8").split("\n");

  return lines
    .filter((line) => line.startsWith("|"))
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()))
    .filter((cells) => cells.length === 7)
    .filter((cells) => cells[0] !== "Order" && cells[0] !== "---")
    .map((cells) => ({
      order: cells[0],
      slug: cells[1],
      dependsOn: cells[3],
      status: cells[4],
      taskDoc: cells[5]
    }));
}

const rows = readQueueRows();
const done = new Set(rows.filter((row) => row.status === "done").map((row) => row.slug));

const nextTask = rows.find((row) => {
  if (row.status !== "pending") {
    return false;
  }

  if (row.dependsOn === "-") {
    return true;
  }

  return row.dependsOn
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .every((dependency) => done.has(dependency));
});

if (!nextTask) {
  console.log("No ready pending tasks. Check blocked work or update dependency statuses.");
  process.exit(0);
}

console.log(`Next task: ${nextTask.slug}`);
console.log(`Queue order: ${nextTask.order}`);
console.log(`Task doc: ${nextTask.taskDoc}`);
