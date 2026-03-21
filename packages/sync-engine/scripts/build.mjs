import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryJsPath = path.join(packageRoot, "src/index.js");
const entryTypesPath = path.join(packageRoot, "src/index.d.ts");

assert.ok(fs.existsSync(entryJsPath), "Missing src/index.js");
assert.ok(fs.existsSync(entryTypesPath), "Missing src/index.d.ts");

const syncEngineModule = await import(pathToFileURL(entryJsPath).href);
const engine = syncEngineModule.createSyncEngine({ accountId: "acct-1" });

let snapshot = engine.getSnapshot();
assert.equal(snapshot.account, null);
assert.equal(snapshot.retryCount, 0);

snapshot = engine.applyRemoteSnapshot({
  devices: [
    {
      deviceId: "device-1",
      ownerUid: "acct-1",
      platform: "mac",
      label: "Front Desk Mac",
      agentVersion: "0.0.1",
      status: "online",
      preferredPromptMode: "guided",
      currentQueueItemId: null,
      currentSessionId: null,
      online: true,
      lastHeartbeatAt: "2026-03-17T00:00:00.000Z",
      createdAt: "2026-03-17T00:00:00.000Z",
      updatedAt: "2026-03-17T00:00:00.000Z"
    }
  ]
});

assert.equal(snapshot.devices.length, 1);

snapshot = engine.noteRetry();
assert.equal(snapshot.retryCount, 1);

console.log("sync-engine build check passed.");
