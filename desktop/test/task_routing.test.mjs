import test from "node:test";
import assert from "node:assert/strict";

import {
  buildOpenWorkspaceInApplicationCommand,
  normalizeTaskExecutionRuntime,
  resolveContinuationRuntime,
  taskCanQueueReply,
  taskReplyActionLabel,
} from "../renderer/task_routing.mjs";

const runnableRuntimes = [
  {
    id: "codex",
    supportsTaskExecution: true,
    supportsSessionResume: true,
  },
  {
    id: "claude-code",
    supportsTaskExecution: true,
    supportsSessionResume: true,
  },
  {
    id: "gemini-cli",
    supportsTaskExecution: true,
    supportsSessionResume: true,
  },
];

test("normalizeTaskExecutionRuntime prefers the requested runtime when runnable", () => {
  const runtimeId = normalizeTaskExecutionRuntime({
    requestedAgentRuntimeId: "claude-code",
    preferredAgentRuntimeId: "codex",
    runtimes: runnableRuntimes,
  });

  assert.equal(runtimeId, "claude-code");
});

test("resolveContinuationRuntime locks follow-ups to the resumable session runtime", () => {
  const runtimeId = resolveContinuationRuntime({
    requestedAgentRuntimeId: "gemini-cli",
    preferredAgentRuntimeId: "codex",
    runtimes: runnableRuntimes,
    resumeSessionId: "claude-session-123",
    resumeSessionRuntimeId: "claude-code",
  });

  assert.equal(runtimeId, "claude-code");
});

test("taskCanQueueReply requires a resumable runtime", () => {
  const nonResumableRuntimes = [
    ...runnableRuntimes,
    {
      id: "one-shot",
      supportsTaskExecution: true,
      supportsSessionResume: false,
    },
  ];

  assert.equal(
    taskCanQueueReply(
      {
        status: "running",
        agentRuntimeId: "one-shot",
      },
      nonResumableRuntimes,
    ),
    false,
  );

  assert.equal(
    taskCanQueueReply(
      {
        status: "running",
        agentRuntimeId: "claude-code",
      },
      runnableRuntimes,
    ),
    true,
  );
  assert.equal(
    taskReplyActionLabel(
      {
        status: "completed",
        sessionId: "claude-session-123",
        agentRuntimeId: "claude-code",
      },
      runnableRuntimes,
    ),
    "Reply",
  );
});

test("buildOpenWorkspaceInApplicationCommand keeps the explicit editor payload intact", () => {
  const command = buildOpenWorkspaceInApplicationCommand({
    ownerUid: "user-1",
    desktopDeviceId: "desktop-1",
    mobileInstallationId: "mobile-1",
    applicationId: "cursor",
    appName: "Cursor",
    appPath: "/Applications/Cursor.app",
    workspacePath: "/tmp/project",
  });

  assert.deepEqual(command, {
    ownerUid: "user-1",
    desktopDeviceId: "desktop-1",
    mobileInstallationId: "mobile-1",
    type: "open_workspace_in_application",
    applicationId: "cursor",
    appName: "Cursor",
    appPath: "/Applications/Cursor.app",
    workspacePath: "/tmp/project",
    status: "queued",
    createdAt: "serverTimestamp",
    updatedAt: "serverTimestamp",
  });
});
