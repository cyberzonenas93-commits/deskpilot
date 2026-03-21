import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const commands = [
  "npm --prefix apps/web run test",
  "npm --prefix apps/desktop-mac run test",
  "npm --prefix apps/desktop-windows run test"
];

for (const command of commands) {
  console.log(`\n$ ${command}`);
  execSync(command, {
    cwd: root,
    stdio: "inherit"
  });
}

console.log("\nproduct UX smoke passed.");
