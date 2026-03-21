import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const commands = [
  "node scripts/check-memory.mjs",
  "node scripts/validate-queue.mjs",
  "npm --prefix packages/sync-engine run test",
  "npm --prefix services/signaling run test",
  "npm --prefix apps/web run build",
  "node scripts/hosting-sanity.mjs",
  "npm --prefix apps/desktop-mac run build",
  "npm --prefix apps/desktop-windows run build",
  "npm run smoke:product-ux",
  "npm --prefix packages/agent-sdk run build",
  "npm --prefix packages/agent-sdk run test",
  "npm run smoke:transport",
  "npm run smoke:webrtc",
  "npm run smoke:connectivity",
  "npm run smoke:turn-relay",
  "npm run smoke:network-matrix",
  "npm run smoke:native-runtime",
  "npm run smoke:realtime"
];

for (const command of commands) {
  console.log(`\n$ ${command}`);
  execSync(command, {
    cwd: root,
    stdio: "inherit"
  });
}

console.log("\nrelease smoke suite passed.");
