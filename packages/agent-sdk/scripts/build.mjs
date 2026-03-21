import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryJsPath = path.join(packageRoot, "src/index.js");
const entryTypesPath = path.join(packageRoot, "src/index.d.ts");

assert.ok(fs.existsSync(entryJsPath), "Missing src/index.js");
assert.ok(fs.existsSync(entryTypesPath), "Missing src/index.d.ts");

const agentSdk = await import(pathToFileURL(entryJsPath).href);
const runner = agentSdk.createAgentRunner({
  platform: "mac",
  now: (() => {
    let tick = 0;
    return () => `2026-03-17T07:00:0${tick++}.000Z`;
  })()
});
const adapter = agentSdk.createCodexAdapter({
  now: () => "2026-03-17T07:00:10.000Z"
});
const queueItems = new Map([
  [
    "queue-1",
    {
      queueItemId: "queue-1",
      ownerUid: "acct-1",
      requesterUid: "acct-1",
      deviceId: "device-1",
      sessionId: null,
      status: "queued",
      priority: 2,
      summary: "Help me reconnect the host.",
      errorCode: null,
      errorMessage: null,
      createdAt: "2026-03-17T07:00:11.000Z",
      updatedAt: "2026-03-17T07:00:11.000Z",
      claimedAt: null,
      closedAt: null,
      claimLeaseUntil: null
    }
  ]
]);
const queueExecutor = agentSdk.createFirestoreAgentQueueExecutor({
  accountId: "acct-1",
  deviceId: "device-1",
  readQueuedPromptWork: async () => [...queueItems.values()],
  claimQueueItemLease: async ({ queueItem, leaseMinutes, now }) => {
    const currentQueueItem = queueItems.get(queueItem.queueItemId);

    if (!currentQueueItem || currentQueueItem.status !== "queued") {
      return null;
    }

    const claimedAt = now();
    const claimedQueueItem = {
      ...currentQueueItem,
      status: "claimed",
      claimedAt,
      claimLeaseUntil: new Date(
        new Date(claimedAt).getTime() + (leaseMinutes * 60 * 1000)
      ).toISOString(),
      updatedAt: claimedAt
    };

    queueItems.set(claimedQueueItem.queueItemId, claimedQueueItem);
    return claimedQueueItem;
  },
  writeQueueItem: async ({ queueItem }) => {
    queueItems.set(queueItem.queueItemId, queueItem);
    return queueItem;
  },
  appendQueueItemEvent: async (event) => event,
  now: (() => {
    let tick = 0;
    return () => `2026-03-17T07:00:1${tick++}.000Z`;
  })()
});

const completed = await runner.runTask({
  taskId: "task-1",
  accountId: "acct-1",
  deviceId: "device-1",
  summary: "Register the host device.",
  commandType: "register_device",
  handler: () => ({
    title: "Registration is ready",
    message: "DeskPilot finished this bounded agent task.",
    nextStep: "Move to the next task."
  })
});

assert.equal(completed.task.status, "completed");
assert.match(completed.result.title, /Registration is ready/);
assert.equal(adapter.taskToCommandEnvelope({ task: completed.task }).kind, "command");
assert.equal(
  adapter.resultToResponseEnvelope({
    task: completed.task,
    result: completed.result
  }).kind,
  "prompt_response"
);
assert.equal((await queueExecutor.readNextQueuedPromptWork()).length, 1);
assert.equal(
  (await queueExecutor.runNextQueuedPromptWork({
    handler: async ({ reportProgress }) => {
      await reportProgress("DeskPilot is working on the queued prompt.");
      return {
        kind: "success",
        title: "Prompt work is complete",
        message: "DeskPilot finished the queued prompt.",
        nextStep: "Review the result in the account feed.",
        details: []
      };
    }
  })).status,
  "completed"
);

console.log("agent-sdk build check passed.");
