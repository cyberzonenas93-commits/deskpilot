const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  buildRuntimeLaunchPlan,
  scanStructuredRuntimeEvent,
} = require("../lib/task_runner");

test("buildRuntimeLaunchPlan configures Claude Code for resumable stream-json runs", () => {
  const plan = buildRuntimeLaunchPlan({
    runtime: {
      id: "claude-code",
      command: "claude",
      name: "Claude Code",
      sessionKind: "session",
      supportsSessionResume: true,
    },
    task: {
      taskId: "task-claude-1",
    },
    cwd: "/tmp/project",
    sandboxMode: "workspace-write",
    promptText: "Summarize the repo changes.",
    resumeSessionId: "claude-session-1",
    extraDirectories: ["/tmp/attachments"],
  });

  assert.equal(plan.command, "claude");
  assert.equal(plan.initialSessionId, "claude-session-1");
  assert.ok(plan.args.includes("--resume"));
  assert.ok(plan.args.includes("--output-format"));
  assert.ok(plan.args.includes("stream-json"));
  assert.ok(plan.args.includes("--permission-mode"));
  assert.ok(plan.args.includes("acceptEdits"));
});

test("buildRuntimeLaunchPlan gives Aider a deterministic history-backed session", () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "deskpilot-aider-"));

  const plan = buildRuntimeLaunchPlan({
    runtime: {
      id: "aider",
      command: "aider",
      name: "Aider",
      sessionKind: "session",
      supportsSessionResume: true,
    },
    task: {
      taskId: "task-aider-1",
    },
    cwd,
    sandboxMode: "workspace-write",
    promptText: "Apply the smallest possible fix.",
    resumeSessionId: "",
  });

  assert.equal(plan.command, "aider");
  assert.equal(plan.initialSessionId, "aider-task-aider-1");
  assert.ok(plan.args.includes("--chat-history-file"));
  assert.ok(plan.args.includes("--message"));
  assert.ok(plan.args.includes("Apply the smallest possible fix."));
  assert.ok(
    plan.args.some((arg) => String(arg).includes(".deskpilot/sessions")),
  );
});

test("scanStructuredRuntimeEvent extracts Codex session ids and final messages", () => {
  const threadStarted = scanStructuredRuntimeEvent(
    { id: "codex" },
    {
      type: "thread.started",
      thread_id: "codex-thread-123",
    },
  );
  const completedMessage = scanStructuredRuntimeEvent(
    { id: "codex" },
    {
      type: "item.completed",
      item: {
        type: "agent_message",
        text: "Finished the task.",
      },
    },
  );

  assert.equal(threadStarted.sessionId, "codex-thread-123");
  assert.equal(completedMessage.finalMessage, "Finished the task.");
  assert.equal(completedMessage.appendFinalMessage, false);
});
