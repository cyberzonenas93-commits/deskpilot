import assert from "node:assert/strict";
import test from "node:test";

import { createAgentRunner, createCodexAdapter, createFirestoreAgentQueueExecutor } from "../src/index.js";
import {
  createClaimedQueueItem,
  createSyncEngine,
  isQueueItemClaimable
} from "../../sync-engine/src/index.js";

function createTestRunner() {
  return createAgentRunner({
    platform: "mac",
    now: (() => {
      let tick = 0;
      return () => `2026-03-17T07:00:0${tick++}.000Z`;
    })()
  });
}

function createQueuedPrompt(overrides = {}) {
  return {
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
    createdAt: "2026-03-17T07:30:00.000Z",
    updatedAt: "2026-03-17T07:30:00.000Z",
    claimedAt: null,
    closedAt: null,
    claimLeaseUntil: null,
    ...overrides
  };
}

function createQueueExecutorHarness(queueItems, options = {}) {
  const queueMap = new Map(queueItems.map((queueItem) => [queueItem.queueItemId, structuredClone(queueItem)]));
  const events = [];
  const writes = [];
  const rejectedClaims = new Set(options.rejectedClaims || []);
  const executor = createFirestoreAgentQueueExecutor({
    accountId: "acct-1",
    deviceId: "device-1",
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    now: (() => {
      const timestamps = [
        "2026-03-17T07:30:01.000Z",
        "2026-03-17T07:30:02.000Z",
        "2026-03-17T07:30:03.000Z",
        "2026-03-17T07:30:04.000Z",
        "2026-03-17T07:30:05.000Z",
        "2026-03-17T07:30:06.000Z",
        "2026-03-17T07:30:07.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T07:30:08.000Z";
    })(),
    readQueuedPromptWork: async ({ statuses, limit, deviceId }) =>
      [...queueMap.values()]
        .filter((queueItem) =>
          statuses.includes(queueItem.status)
          && (deviceId === null || queueItem.deviceId === deviceId)
        )
        .sort((left, right) =>
          (right.priority - left.priority)
          || left.createdAt.localeCompare(right.createdAt)
          || left.updatedAt.localeCompare(right.updatedAt)
        )
        .slice(0, limit),
    claimQueueItemLease: async ({ queueItem, leaseMinutes, now }) => {
      if (rejectedClaims.has(queueItem.queueItemId)) {
        return null;
      }

      const claimedAt = now();
      const currentQueueItem = queueMap.get(queueItem.queueItemId);

      if (!currentQueueItem || !isQueueItemClaimable(currentQueueItem, claimedAt)) {
        return null;
      }

      const claimedQueueItem = createClaimedQueueItem({
        queueItem: currentQueueItem,
        claimedAt,
        leaseMinutes
      });

      queueMap.set(claimedQueueItem.queueItemId, structuredClone(claimedQueueItem));
      return claimedQueueItem;
    },
    writeQueueItem: async ({ queueItem }) => {
      const copy = structuredClone(queueItem);
      queueMap.set(copy.queueItemId, copy);
      writes.push(copy);
      return copy;
    },
    appendQueueItemEvent: async ({ queueItemId, event }) => {
      const copy = structuredClone(event);
      events.push({ queueItemId, event: copy });
      return {
        ownerUid: "acct-1",
        queueItemId,
        ...copy
      };
    }
  });

  return {
    executor,
    queueMap,
    events,
    writes
  };
}

test("agent runner starts and completes a bounded task", async () => {
  const lifecycleEvents = [];
  const permissionEvents = [];
  const protocolEvents = [];
  const runner = createAgentRunner({
    platform: "mac",
    now: (() => {
      let tick = 0;
      return () => `2026-03-17T07:10:0${tick++}.000Z`;
    })(),
    onLifecycleEvent: (event) => lifecycleEvents.push(event.type),
    onPermissionEvent: (event) => permissionEvents.push(event.taskId),
    onProtocolEvent: (event) => protocolEvents.push(event.type)
  });

  const output = await runner.runTask({
    taskId: "task-start",
    accountId: "acct-1",
    deviceId: "device-1",
    summary: "Register the host device.",
    handler: () => "DeskPilot finished the task."
  });

  assert.equal(output.task.status, "completed");
  assert.deepEqual(lifecycleEvents, ["task_started", "task_completed"]);
  assert.deepEqual(permissionEvents, ["task-start"]);
  assert.deepEqual(protocolEvents, ["task_started", "task_completed"]);
});

test("agent runner can cancel a task before it finishes", async () => {
  const runner = createTestRunner();

  const output = await runner.runTask({
    taskId: "task-cancel",
    accountId: "acct-1",
    summary: "Stop the current stream.",
    handler: () => {
      runner.cancelTask("task-cancel", "The operator changed direction.");
      return "This should not become the final result.";
    }
  });

  assert.equal(output.task.status, "cancelled");
  assert.match(output.result.title, /cancelled/i);
});

test("agent runner maps thrown failures into plain-English results", async () => {
  const runner = createTestRunner();

  const output = await runner.runTask({
    taskId: "task-fail",
    accountId: "acct-1",
    summary: "Open the file browser.",
    handler: () => {
      throw new Error("The host could not open the requested folder.");
    }
  });

  assert.equal(output.task.status, "failed");
  assert.match(output.result.title, /needs another try/i);
  assert.match(output.result.message, /requested folder/i);
});

test("agent runner maps blocked permissions into user-facing results", async () => {
  const runner = createTestRunner();

  const output = await runner.runTask({
    taskId: "task-permission",
    accountId: "acct-1",
    summary: "Capture the screen.",
    checks: {
      screen: false
    },
    handler: () => "This should never run."
  });

  assert.equal(output.task.status, "failed");
  assert.match(output.result.title, /permission first/i);
  assert.match(output.result.nextStep, /permissions screen/i);
});

test("codex adapter translates task requests into command envelopes", () => {
  const adapter = createCodexAdapter({
    now: () => "2026-03-17T07:20:00.000Z"
  });

  const envelope = adapter.taskToCommandEnvelope({
    task: {
      taskId: "task-adapter-1",
      accountId: "acct-1",
      deviceId: "device-1",
      commandType: "register_device",
      summary: "Register the host device."
    }
  });

  assert.equal(envelope.kind, "command");
  assert.equal(envelope.payload.commandType, "register_device");
  assert.equal(envelope.payload.args.taskId, "task-adapter-1");
});

test("codex adapter translates task results into response envelopes", () => {
  const adapter = createCodexAdapter({
    now: () => "2026-03-17T07:21:00.000Z"
  });

  const envelope = adapter.resultToResponseEnvelope({
    task: {
      taskId: "task-adapter-2",
      accountId: "acct-1",
      deviceId: "device-1",
      commandType: "capture_screen",
      summary: "Share the screen."
    },
    result: {
      kind: "success",
      title: "Screen share is ready",
      message: "DeskPilot prepared the screen share.",
      nextStep: "Open the session when you are ready."
    }
  });

  assert.equal(envelope.kind, "prompt_response");
  assert.match(envelope.payload.result.title, /Screen share is ready/);
  assert.match(envelope.payload.responseText, /prepared the screen share/i);
});

test("codex adapter maps failures into short plain-English envelopes", () => {
  const adapter = createCodexAdapter({
    now: () => "2026-03-17T07:22:00.000Z"
  });

  const envelope = adapter.failureToResponseEnvelope({
    task: {
      taskId: "task-adapter-3",
      accountId: "acct-1",
      deviceId: "device-1",
      commandType: "browse_files",
      summary: "Open the file browser."
    },
    error: new Error("The host could not open the requested folder.")
  });

  assert.equal(envelope.kind, "prompt_response");
  assert.match(envelope.payload.result.title, /needs another try/i);
  assert.match(envelope.payload.result.message, /requested folder/i);
});

test("firestore queue executor reads and claims queued prompt work", async () => {
  const harness = createQueueExecutorHarness([
    createQueuedPrompt({
      queueItemId: "queue-1",
      deviceId: "device-1"
    })
  ]);

  const nextWork = await harness.executor.readNextQueuedPromptWork();
  const claimedWork = await harness.executor.claimNextQueuedPromptWork();

  assert.equal(nextWork.length, 1);
  assert.equal(nextWork[0].queueItemId, "queue-1");
  assert.equal(claimedWork.queueItemId, "queue-1");
  assert.equal(harness.queueMap.get("queue-1").status, "claimed");
  assert.equal(harness.events[0].event.eventType, "claimed");
});

test("firestore queue executor skips actively leased work and claims the next ready prompt", async () => {
  const harness = createQueueExecutorHarness([
    createQueuedPrompt({
      queueItemId: "queue-busy",
      status: "claimed",
      claimLeaseUntil: "2026-03-17T07:40:00.000Z",
      claimedAt: "2026-03-17T07:29:30.000Z",
      updatedAt: "2026-03-17T07:29:30.000Z"
    }),
    createQueuedPrompt({
      queueItemId: "queue-ready",
      createdAt: "2026-03-17T07:31:00.000Z",
      updatedAt: "2026-03-17T07:31:00.000Z"
    })
  ]);

  const claimedWork = await harness.executor.claimNextQueuedPromptWork();

  assert.equal(claimedWork.queueItemId, "queue-ready");
  assert.equal(harness.queueMap.get("queue-busy").status, "claimed");
  assert.equal(harness.queueMap.get("queue-ready").status, "claimed");
});

test("firestore queue executor can reclaim work after a stale claim lease expires", async () => {
  const harness = createQueueExecutorHarness([
    createQueuedPrompt({
      queueItemId: "queue-stale",
      status: "claimed",
      claimedAt: "2026-03-17T07:00:00.000Z",
      claimLeaseUntil: "2026-03-17T07:10:00.000Z",
      updatedAt: "2026-03-17T07:10:00.000Z"
    })
  ]);

  const claimedWork = await harness.executor.claimNextQueuedPromptWork();

  assert.equal(claimedWork.queueItemId, "queue-stale");
  assert.equal(harness.queueMap.get("queue-stale").status, "claimed");
  assert.equal(harness.queueMap.get("queue-stale").claimedAt, "2026-03-17T07:30:01.000Z");
  assert.equal(harness.queueMap.get("queue-stale").claimLeaseUntil, "2026-03-17T07:40:01.000Z");
});

test("firestore queue executor can move to the next prompt when a transactional claim loses the first race", async () => {
  const harness = createQueueExecutorHarness(
    [
      createQueuedPrompt({
        queueItemId: "queue-race"
      }),
      createQueuedPrompt({
        queueItemId: "queue-next",
        createdAt: "2026-03-17T07:31:00.000Z",
        updatedAt: "2026-03-17T07:31:00.000Z"
      })
    ],
    {
      rejectedClaims: ["queue-race"]
    }
  );

  const claimedWork = await harness.executor.claimNextQueuedPromptWork();

  assert.equal(claimedWork.queueItemId, "queue-next");
  assert.equal(harness.queueMap.get("queue-race").status, "queued");
  assert.equal(harness.queueMap.get("queue-next").status, "claimed");
});

test("firestore queue executor persists progress and completion summaries", async () => {
  const harness = createQueueExecutorHarness([
    createQueuedPrompt({
      queueItemId: "queue-2",
      deviceId: "device-1"
    })
  ]);

  const output = await harness.executor.runNextQueuedPromptWork({
    handler: async ({ reportProgress }) => {
      await reportProgress({
        message: "DeskPilot is halfway through the prompt.",
        severity: "info"
      });

      return {
        kind: "success",
        title: "Prompt work is complete",
        message: "DeskPilot finished the prompt and saved the answer.",
        nextStep: "Review the result in the account feed.",
        details: []
      };
    }
  });

  assert.equal(output.status, "completed");
  assert.equal(output.queueItem.status, "completed");
  assert.equal(harness.queueMap.get("queue-2").status, "completed");
  assert.match(harness.queueMap.get("queue-2").closedAt, /2026-03-17T07:30:0[45]\.000Z/);
  assert.deepEqual(
    harness.events.map((entry) => entry.event.eventType),
    ["claimed", "progress", "progress", "completed"]
  );
  assert.equal(
    harness.writes.filter((entry) => entry.status === "in_progress")[0].claimLeaseUntil,
    "2026-03-17T07:40:02.000Z"
  );
  assert.match(harness.events[2].event.message, /halfway through the prompt/i);
  assert.match(output.responseEnvelope.payload.result.title, /Prompt work is complete/);
});

test("firestore queue executor persists plain-English failure summaries", async () => {
  const harness = createQueueExecutorHarness([
    createQueuedPrompt({
      queueItemId: "queue-3",
      deviceId: "device-1"
    })
  ]);

  const output = await harness.executor.runNextQueuedPromptWork({
    handler: async () => {
      throw new Error("The host lost its connection.");
    }
  });

  assert.equal(output.status, "failed");
  assert.equal(output.queueItem.status, "failed");
  assert.equal(harness.queueMap.get("queue-3").status, "failed");
  assert.match(harness.queueMap.get("queue-3").errorMessage, /lost its connection/i);
  assert.deepEqual(
    harness.events.map((entry) => entry.event.eventType),
    ["claimed", "progress", "failed"]
  );
  assert.match(output.result.message, /lost its connection/i);
});
