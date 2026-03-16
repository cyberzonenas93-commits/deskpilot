const { EventEmitter } = require("events");
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const { spawn, spawnSync } = require("child_process");
const {
  detectAgentRuntimes,
  resolveAgentRuntime,
} = require("./agent_integrations");

const MAX_LOG_LINES = 250;
const MAX_TASK_RUNTIME_MS = 10 * 60 * 1000;
const MAX_ATTACHMENT_DOWNLOAD_BYTES = 20 * 1024 * 1024;
const DEFAULT_AGENT_RUNTIME_ID = "codex";
const DANGEROUS_PATTERN =
  /\b(rm|del|delete|erase|remove|reset|drop|truncate|format|deploy|publish|push|force|chmod|chown|kill|shutdown|reboot|payment|charge|refund|payout)\b/i;
const IGNORED_STDERR_PATTERNS = [
  /codex_core::shell_snapshot: Failed to delete shell snapshot/i,
  /No such file or directory/i,
];

function shouldIgnoreStderrLine(line) {
  const normalized = String(line || "").trim();
  if (!normalized) {
    return true;
  }

  return IGNORED_STDERR_PATTERNS.some((pattern) => pattern.test(normalized));
}

function normalizeSandboxMode(value) {
  if (value === "read-only" || value === "danger-full-access") {
    return value;
  }
  return "workspace-write";
}

function pathExists(targetPath) {
  try {
    return fs.existsSync(targetPath);
  } catch {
    return false;
  }
}

function resolveCodexCommand(explicitCommand) {
  const candidates = [
    explicitCommand,
    process.env.CODEX_BIN,
    "/Applications/Codex.app/Contents/Resources/codex",
    "codex",
    "codex.exe",
    "codex.cmd",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (path.isAbsolute(candidate) && pathExists(candidate)) {
      return candidate;
    }

    const lookup = process.platform === "win32" ? "where" : "which";
    const result = spawnSync(lookup, [candidate], { stdio: "ignore" });
    if (result.status === 0) {
      return candidate;
    }
  }

  return candidates[0] || "codex";
}

function sanitizeFileName(fileName) {
  return String(fileName || "")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120);
}

function extensionForContentType(contentType) {
  const normalized = String(contentType || "").toLowerCase().trim();
  if (normalized.startsWith("image/jpeg")) {
    return ".jpg";
  }
  if (normalized.startsWith("image/png")) {
    return ".png";
  }
  if (normalized.startsWith("image/webp")) {
    return ".webp";
  }
  if (normalized.startsWith("image/gif")) {
    return ".gif";
  }
  if (normalized.startsWith("video/mp4")) {
    return ".mp4";
  }
  if (normalized.startsWith("video/quicktime")) {
    return ".mov";
  }
  return "";
}

async function downloadAttachmentFile(attachment, targetDir, index) {
  if (typeof fetch !== "function") {
    throw new Error("fetch is not available in this DeskPilot runtime.");
  }

  const downloadUrl = String(attachment.downloadUrl || "").trim();
  if (!downloadUrl) {
    throw new Error("Attachment is missing its download URL.");
  }

  const response = await fetch(downloadUrl);
  if (!response.ok) {
    throw new Error(`Attachment download failed with ${response.status}.`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length > MAX_ATTACHMENT_DOWNLOAD_BYTES) {
    throw new Error(
      `Attachment is larger than ${Math.round(
        MAX_ATTACHMENT_DOWNLOAD_BYTES / (1024 * 1024),
      )} MB.`,
    );
  }

  const originalName = sanitizeFileName(attachment.name || "");
  const derivedExtension =
    path.extname(originalName) || extensionForContentType(attachment.contentType);
  const baseName =
    path.basename(originalName || `attachment-${index + 1}`, derivedExtension) ||
    `attachment-${index + 1}`;
  const targetPath = path.join(
    targetDir,
    `${baseName}${derivedExtension || ""}`,
  );
  await fs.promises.writeFile(targetPath, buffer);
  return targetPath;
}

async function stagePromptMediaAttachments(taskId, attachments) {
  const normalized = Array.isArray(attachments)
    ? attachments
        .filter((item) => item && typeof item === "object")
        .map((item) => ({ ...item }))
    : [];

  if (normalized.length === 0) {
    return {
      promptPrefix: "",
      extraDirectories: [],
      localPaths: [],
      cleanup: async () => {},
    };
  }

  const targetDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), `deskpilot-media-${taskId}-`),
  );
  const staged = [];

  for (let index = 0; index < normalized.length; index += 1) {
    const attachment = normalized[index];
    const summary = {
      name: String(attachment.name || `attachment-${index + 1}`),
      kind: String(attachment.kind || "file"),
      contentType: String(attachment.contentType || ""),
      downloadUrl: String(attachment.downloadUrl || "").trim(),
      localPath: "",
      issue: "",
    };

    const sizeBytes = Number(attachment.sizeBytes || 0);
    if (sizeBytes > MAX_ATTACHMENT_DOWNLOAD_BYTES) {
      summary.issue = `Skipped local download because it is larger than ${Math.round(
        MAX_ATTACHMENT_DOWNLOAD_BYTES / (1024 * 1024),
      )} MB.`;
      staged.push(summary);
      continue;
    }

    try {
      summary.localPath = await downloadAttachmentFile(attachment, targetDir, index);
    } catch (error) {
      summary.issue = error.message || "DeskPilot could not stage this attachment locally.";
    }
    staged.push(summary);
  }

  const lines = [
    "DeskPilot attached media to this request.",
    "Use the local file paths below when you inspect the attachments, and fall back to the download URLs if needed.",
  ];

  staged.forEach((attachment, index) => {
    lines.push(
      `${index + 1}. ${attachment.name} (${attachment.kind || "file"}${
        attachment.contentType ? `, ${attachment.contentType}` : ""
      })`,
    );
    if (attachment.localPath) {
      lines.push(`   Local path: ${attachment.localPath}`);
    }
    if (attachment.downloadUrl) {
      lines.push(`   Download URL: ${attachment.downloadUrl}`);
    }
    if (attachment.issue) {
      lines.push(`   Note: ${attachment.issue}`);
    }
  });

  return {
    promptPrefix: `${lines.join("\n")}\n\n`,
    extraDirectories: [targetDir],
    localPaths: staged
      .map((attachment) => String(attachment.localPath || "").trim())
      .filter(Boolean),
    cleanup: async () => {
      try {
        await fs.promises.rm(targetDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failures for temp prompt media.
      }
    },
  };
}

function isDangerousPrompt(prompt, sandboxMode) {
  return sandboxMode === "danger-full-access" || DANGEROUS_PATTERN.test(prompt || "");
}

function isPathInside(candidatePath, parentPath) {
  const normalizedCandidate = path.resolve(candidatePath);
  const normalizedParent = path.resolve(parentPath);
  return (
    normalizedCandidate === normalizedParent ||
    normalizedCandidate.startsWith(`${normalizedParent}${path.sep}`)
  );
}

function assessTaskRisk(task, settings, workspaces) {
  const cwd = String(task.cwd || "").trim();
  const prompt = String(task.prompt || "");
  const sandboxMode = normalizeSandboxMode(task.sandboxMode);
  const fileAccessMode = settings?.fileAccessMode || "prompt";
  const dangerousActionMode = settings?.dangerousActionMode || "prompt";
  const savedPaths = (workspaces || []).map((workspace) => workspace.path).filter(Boolean);
  const insideWorkspace = cwd
    ? savedPaths.some((workspacePath) => isPathInside(cwd, workspacePath))
    : false;

  if (!cwd) {
    return {
      blocked: true,
      needsApproval: false,
      reason: "The task is missing a working directory.",
    };
  }

  if (!pathExists(cwd)) {
    return {
      blocked: true,
      needsApproval: false,
      reason: `The working directory does not exist: ${cwd}`,
    };
  }

  if (fileAccessMode === "workspaces" && !insideWorkspace) {
    return {
      blocked: true,
      needsApproval: false,
      reason: "This desktop is limited to saved workspaces only.",
    };
  }

  if (fileAccessMode === "prompt" && !insideWorkspace) {
    return {
      blocked: false,
      needsApproval: true,
      reason: "This task wants to work outside the saved workspaces on this computer.",
    };
  }

  if (dangerousActionMode === "prompt" && isDangerousPrompt(prompt, sandboxMode)) {
    return {
      blocked: false,
      needsApproval: true,
      reason: "This task appears to contain destructive or deployment-related actions.",
    };
  }

  return {
    blocked: false,
    needsApproval: false,
    reason: "",
  };
}

function normalizeAgentRuntimeId(value) {
  return String(value || DEFAULT_AGENT_RUNTIME_ID).trim() || DEFAULT_AGENT_RUNTIME_ID;
}

function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function uniquePaths(values = []) {
  return [
    ...new Set(
      values
        .map((entry) => String(entry || "").trim())
        .filter(Boolean)
        .map((entry) => path.resolve(entry)),
    ),
  ];
}

function sanitizeSessionFragment(value, fallback = "session") {
  const normalized = String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || fallback;
}

function makeSyntheticSessionId(runtimeId, taskId) {
  return `${sanitizeSessionFragment(runtimeId, "runtime")}-${sanitizeSessionFragment(taskId, "task")}`;
}

function ensureParentDir(targetPath) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
}

function buildAiderHistoryPath(cwd, sessionId) {
  return path.join(
    cwd,
    ".deskpilot",
    "sessions",
    `${sanitizeSessionFragment(sessionId, "aider-session")}.chat.md`,
  );
}

function findNestedStringByKeys(value, keys = [], depth = 0) {
  if (depth > 6 || value == null) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findNestedStringByKeys(entry, keys, depth + 1);
      if (found) {
        return found;
      }
    }
    return "";
  }

  if (typeof value !== "object") {
    return "";
  }

  for (const key of keys) {
    if (value[key] == null) {
      continue;
    }
    const found = findNestedStringByKeys(value[key], keys, depth + 1);
    if (found) {
      return found;
    }
  }

  for (const nested of Object.values(value)) {
    const found = findNestedStringByKeys(nested, keys, depth + 1);
    if (found) {
      return found;
    }
  }

  return "";
}

function extractTextContent(value, depth = 0) {
  if (depth > 6 || value == null) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (Array.isArray(value)) {
    const parts = value
      .map((entry) => extractTextContent(entry, depth + 1))
      .filter(Boolean);
    return parts.join("\n").trim();
  }

  if (typeof value !== "object") {
    return "";
  }

  if (value.type === "text" && typeof value.text === "string") {
    return value.text.trim();
  }

  const preferredKeys = [
    "result",
    "response",
    "text",
    "message",
    "content",
    "output",
    "delta",
    "answer",
    "assistant",
    "summary",
  ];
  for (const key of preferredKeys) {
    if (value[key] == null) {
      continue;
    }
    const extracted = extractTextContent(value[key], depth + 1);
    if (extracted) {
      return extracted;
    }
  }

  if (Array.isArray(value.content)) {
    const blocks = value.content
      .map((entry) => extractTextContent(entry, depth + 1))
      .filter(Boolean);
    if (blocks.length > 0) {
      return blocks.join("\n").trim();
    }
  }

  return "";
}

function appendFinalMessage(runtimeState, text, options = {}) {
  const normalized = String(text || "").trim();
  if (!normalized) {
    return "";
  }

  if (options.append) {
    if (!runtimeState.finalMessage) {
      runtimeState.finalMessage = normalized;
    } else if (!runtimeState.finalMessage.endsWith(normalized)) {
      runtimeState.finalMessage = `${runtimeState.finalMessage}${normalized}`;
    }
  } else {
    runtimeState.finalMessage = normalized;
  }

  return runtimeState.finalMessage;
}

function fallbackFinalMessage(runtimeState) {
  if (runtimeState.finalMessage) {
    return runtimeState.finalMessage;
  }

  const visibleLines = runtimeState.stdoutLines
    .map((line) => String(line || "").trim())
    .filter(Boolean)
    .filter((line) => !/^(warning|info|debug)\b/i.test(line));
  if (visibleLines.length === 0) {
    return "";
  }

  return visibleLines.slice(-8).join("\n").trim();
}

function listOpenCodeSessions(command, cwd) {
  try {
    const result = spawnSync(command, ["session", "list", "--format", "json"], {
      cwd,
      env: { ...process.env },
      encoding: "utf8",
    });
    if (result.status !== 0) {
      return [];
    }

    const parsed = JSON.parse(String(result.stdout || "[]"));
    if (Array.isArray(parsed)) {
      return parsed;
    }
    if (Array.isArray(parsed.sessions)) {
      return parsed.sessions;
    }
  } catch {
    // Ignore session-list parsing failures.
  }
  return [];
}

function inferOpenCodeSessionId(command, cwd, sessionTitle) {
  const normalizedTitle = normalizeSearchText(sessionTitle);
  if (!normalizedTitle) {
    return "";
  }

  const sessions = listOpenCodeSessions(command, cwd);
  const match =
    sessions.find((session) =>
      normalizeSearchText(session?.title || "") === normalizedTitle,
    ) ||
    sessions.find((session) =>
      normalizeSearchText(session?.title || "").includes(normalizedTitle),
    ) ||
    sessions.find((session) =>
      normalizeSearchText(session?.name || "").includes(normalizedTitle),
    ) ||
    null;

  return String(match?.id || match?.sessionId || "").trim();
}

function resolveRuntimeCommandOverrides(options = {}) {
  return {
    codex: resolveCodexCommand(options.codexCommand),
  };
}

function resolveInstalledTaskRuntime(runtimeId, options = {}) {
  const normalizedRuntimeId = normalizeAgentRuntimeId(runtimeId);
  const commandOverrides = resolveRuntimeCommandOverrides(options);
  const runtime = resolveAgentRuntime(normalizedRuntimeId, {
    commandOverrides,
  });

  if (!runtime) {
    return null;
  }

  if (runtime.id === DEFAULT_AGENT_RUNTIME_ID) {
    return {
      ...runtime,
      command: resolveCodexCommand(commandOverrides.codex || runtime.command),
    };
  }

  return runtime.command ? runtime : null;
}

function listRunnableAgentRuntimes(options = {}) {
  const commandOverrides = resolveRuntimeCommandOverrides(options);
  return detectAgentRuntimes({ commandOverrides }).filter(
    (runtime) => runtime.supportsTaskExecution === true,
  );
}

function runtimeExitError(runtime, code) {
  const label = runtime?.name || runtime?.id || "Agent runtime";
  return `${label} exited with code ${code}.`;
}

function buildRuntimeLaunchPlan({
  runtime,
  task,
  cwd,
  sandboxMode,
  promptText,
  resumeSessionId,
  extraDirectories = [],
  localPaths = [],
}) {
  const sharedDirectories = uniquePaths(extraDirectories).filter((entry) =>
    pathExists(entry),
  );

  if (runtime.id === "codex") {
    return {
      command: runtime.command,
      args: resumeSessionId
        ? [
            "exec",
            "resume",
            "--json",
            "--skip-git-repo-check",
            "-c",
            'approval_policy="never"',
            resumeSessionId,
            promptText,
          ]
        : [
            "exec",
            "--json",
            "--skip-git-repo-check",
            "-c",
            'approval_policy="never"',
            "-s",
            sandboxMode,
            "-C",
            cwd,
            promptText,
          ],
      initialSessionId: resumeSessionId,
    };
  }

  if (runtime.id === "claude-code") {
    const args = [];
    if (resumeSessionId) {
      args.push("--resume", resumeSessionId);
    }
    sharedDirectories.forEach((directory) => {
      args.push("--add-dir", directory);
    });
    if (sandboxMode === "read-only") {
      args.push("--permission-mode", "plan");
    } else if (sandboxMode === "workspace-write") {
      args.push("--permission-mode", "acceptEdits");
    } else {
      args.push("--dangerously-skip-permissions");
    }
    args.push("-p", promptText, "--output-format", "stream-json");
    return {
      command: runtime.command,
      args,
      initialSessionId: resumeSessionId,
    };
  }

  if (runtime.id === "gemini-cli") {
    const args = [];
    if (resumeSessionId) {
      args.push("--resume", resumeSessionId);
    }
    sharedDirectories.forEach((directory) => {
      args.push("--include-directories", directory);
    });
    if (sandboxMode === "read-only") {
      args.push("--approval-mode", "plan");
    } else {
      args.push("--approval-mode", "yolo");
      if (sandboxMode !== "danger-full-access") {
        args.push("--sandbox");
      }
    }
    args.push("-p", promptText, "--output-format", "stream-json");
    return {
      command: runtime.command,
      args,
      initialSessionId: resumeSessionId,
    };
  }

  if (runtime.id === "aider") {
    const sessionId = resumeSessionId || makeSyntheticSessionId(runtime.id, task.taskId);
    const historyPath = buildAiderHistoryPath(cwd, sessionId);
    ensureParentDir(historyPath);
    const args = [
      "--yes",
      "--no-pretty",
      "--no-auto-commits",
      "--no-dirty-commits",
      "--chat-history-file",
      historyPath,
      "--message",
      promptText,
    ];
    if (resumeSessionId || fs.existsSync(historyPath)) {
      args.push("--restore-chat-history");
    }
    return {
      command: runtime.command,
      args,
      initialSessionId: sessionId,
    };
  }

  if (runtime.id === "goose") {
    const sessionId = resumeSessionId || makeSyntheticSessionId(runtime.id, task.taskId);
    const args = ["run", "--output-format", "stream-json", "-q", "-n", sessionId];
    if (resumeSessionId) {
      args.push("-r");
    }
    args.push("-t", promptText);
    return {
      command: runtime.command,
      args,
      initialSessionId: sessionId,
    };
  }

  if (runtime.id === "opencode") {
    const sessionTitle = resumeSessionId ? "" : `DeskPilot ${sanitizeSessionFragment(task.taskId, "task")}`;
    const args = ["run", "--format", "json"];
    if (resumeSessionId) {
      args.push("--session", resumeSessionId);
    } else if (sessionTitle) {
      args.push("--title", sessionTitle);
    }
    localPaths.forEach((entry) => {
      args.push("--file", entry);
    });
    args.push(promptText);
    return {
      command: runtime.command,
      args,
      initialSessionId: resumeSessionId,
      sessionTitle,
    };
  }

  throw new Error(`DeskPilot does not know how to execute ${runtime.id} yet.`);
}

function scanStructuredRuntimeEvent(runtime, parsed) {
  const runtimeId = runtime?.id || "";
  const sessionId = findNestedStringByKeys(parsed, [
    "session_id",
    "sessionId",
    "sessionID",
    "thread_id",
    "threadId",
  ]);
  const eventType = String(parsed?.type || parsed?.event || "").toLowerCase().trim();
  const extractedText = extractTextContent(parsed);

  if (runtimeId === "codex") {
    if (parsed.type === "thread.started") {
      return {
        sessionId,
        finalMessage: "",
        appendFinalMessage: false,
      };
    }
    if (parsed.type === "item.completed" && parsed.item?.type === "agent_message") {
      return {
        sessionId,
        finalMessage: String(parsed.item.text || "").trim(),
        appendFinalMessage: false,
      };
    }
    return {
      sessionId,
      finalMessage: "",
      appendFinalMessage: false,
    };
  }

  if (runtimeId === "claude-code") {
    if (eventType === "assistant") {
      return {
        sessionId,
        finalMessage: extractTextContent(parsed.message || parsed.content || parsed),
        appendFinalMessage: true,
      };
    }
    if (eventType === "result") {
      return {
        sessionId,
        finalMessage: extractTextContent(parsed.result || parsed),
        appendFinalMessage: false,
      };
    }
  }

  if (runtimeId === "gemini-cli") {
    if (eventType === "message") {
      return {
        sessionId,
        finalMessage: extractTextContent(parsed.message || parsed.content || parsed),
        appendFinalMessage: true,
      };
    }
    if (eventType === "result") {
      return {
        sessionId,
        finalMessage: extractTextContent(parsed.response || parsed.result || parsed),
        appendFinalMessage: false,
      };
    }
  }

  if (/tool/i.test(eventType)) {
    return {
      sessionId,
      finalMessage: "",
      appendFinalMessage: false,
    };
  }

  if (/(result|complete|completed|final|assistant|response|message)/i.test(eventType)) {
    return {
      sessionId,
      finalMessage: extractedText,
      appendFinalMessage: !/(result|complete|completed|final)/i.test(eventType),
    };
  }

  return {
    sessionId,
    finalMessage: "",
    appendFinalMessage: false,
  };
}

class TaskRunner extends EventEmitter {
  constructor(options = {}) {
    super();
    this.runtimeCommandOverrides = resolveRuntimeCommandOverrides(options);
    this.codexCommand = this.runtimeCommandOverrides.codex;
    this.children = new Map();
    this.taskMeta = new Map();
  }

  getState() {
    const runnableRuntimes = listRunnableAgentRuntimes({
      codexCommand: this.codexCommand,
    });
    const activeTaskIds = [...this.children.keys()];
    return {
      codexCommand: this.codexCommand,
      hasCodexBinary: Boolean(resolveCodexCommand(this.codexCommand)),
      defaultAgentRuntimeId: DEFAULT_AGENT_RUNTIME_ID,
      supportedAgentRuntimeIds: runnableRuntimes.map((runtime) => runtime.id),
      availableAgentRuntimes: runnableRuntimes,
      activeTaskId: activeTaskIds[0] || null,
      activeTaskIds,
      activeTaskCount: activeTaskIds.length,
      activeTasks: this.listActiveTasks(),
    };
  }

  listActiveTasks() {
    return [...this.taskMeta.values()].map((task) => ({ ...task }));
  }

  async startTask(task) {
    const agentRuntimeId = normalizeAgentRuntimeId(task.agentRuntimeId);
    const runtime = resolveInstalledTaskRuntime(agentRuntimeId, {
      codexCommand: this.codexCommand,
    });
    if (!runtime) {
      throw new Error(
        `DeskPilot could not find a runnable ${agentRuntimeId} command on this computer.`,
      );
    }
    if (runtime.supportsTaskExecution !== true) {
      throw new Error(`${runtime.name || runtime.id} is detected, but DeskPilot cannot execute it yet.`);
    }

    const sandboxMode = normalizeSandboxMode(task.sandboxMode);
    const cwd = path.resolve(String(task.cwd || ""));
    const resumeSessionId = String(task.resumeSessionId || task.resumeThreadId || "").trim();
    if (resumeSessionId && runtime.supportsSessionResume !== true) {
      throw new Error(`${runtime.name || runtime.id} does not support continuing an earlier session.`);
    }
    const attachmentStage = await stagePromptMediaAttachments(
      task.taskId,
      task.mediaAttachments,
    );
    const promptText = `${attachmentStage.promptPrefix}${String(task.prompt || "")}`;
    const launchPlan = buildRuntimeLaunchPlan({
      runtime,
      task,
      cwd,
      sandboxMode,
      promptText,
      resumeSessionId,
      extraDirectories: attachmentStage.extraDirectories,
      localPaths: attachmentStage.localPaths,
    });

    this.emit("task-event", {
      taskId: task.taskId,
      type: "status",
      status: "running",
      startedAt: new Date().toISOString(),
    });

    let taskMeta = {
      taskId: task.taskId,
      cwd,
      agentRuntimeId,
      sandboxMode,
      resumeSessionId,
      promptPreview: String(task.prompt || "").trim().slice(0, 240),
      startedAt: new Date().toISOString(),
      pid: null,
      command: launchPlan.command,
      runtimeName: runtime.name,
      sessionId: launchPlan.initialSessionId || resumeSessionId || "",
      sessionRuntimeId: runtime.id,
      sessionKind: runtime.sessionKind || "session",
      supportsSessionResume: runtime.supportsSessionResume === true,
      threadId:
        runtime.id === DEFAULT_AGENT_RUNTIME_ID
          ? launchPlan.initialSessionId || resumeSessionId || ""
          : "",
      status: "running",
    };
    this.taskMeta.set(task.taskId, taskMeta);
    const updateTaskMeta = (patch = {}) => {
      taskMeta = {
        ...(this.taskMeta.get(task.taskId) || taskMeta),
        ...patch,
      };
      this.taskMeta.set(task.taskId, taskMeta);
      return taskMeta;
    };

    const child = spawn(launchPlan.command, launchPlan.args, {
      cwd,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    taskMeta = updateTaskMeta({
      pid: child.pid || null,
    });
    this.emit("task-event", {
      taskId: task.taskId,
      type: "process.started",
      process: { ...taskMeta },
    });
    const runtimeTimer = setTimeout(() => {
      this.emit("task-event", {
        taskId: task.taskId,
        type: "log",
        line: `DeskPilot stopped this task after ${Math.round(
          MAX_TASK_RUNTIME_MS / 60000,
        )} minutes so the queue can continue.`,
      });
      child.kill("SIGTERM");
    }, MAX_TASK_RUNTIME_MS);

    this.children.set(task.taskId, child);
    this.emit("task-event", {
      taskId: task.taskId,
      type: "log",
      line: resumeSessionId
        ? `Resuming ${runtime.name || runtime.id} session ${resumeSessionId} from ${cwd}.`
        : `Starting ${runtime.name || runtime.id} in ${cwd} with sandbox ${sandboxMode}.`,
    });
    if (attachmentStage.promptPrefix) {
      this.emit("task-event", {
        taskId: task.taskId,
        type: "log",
        line: "DeskPilot staged media attachments for this prompt.",
      });
    }

    const runtimeState = {
      sessionId: launchPlan.initialSessionId || resumeSessionId || "",
      sessionTitle: launchPlan.sessionTitle || "",
      finalMessage: "",
      lastEmittedFinalMessage: "",
      stdoutLines: [],
    };
    const emitSession = (sessionId) => {
      const normalizedSessionId = String(sessionId || "").trim();
      if (!normalizedSessionId) {
        return;
      }

      runtimeState.sessionId = normalizedSessionId;
      updateTaskMeta({
        sessionId: normalizedSessionId,
        sessionRuntimeId: runtime.id,
        sessionKind: runtime.sessionKind || "session",
        supportsSessionResume: runtime.supportsSessionResume === true,
        threadId: runtime.id === DEFAULT_AGENT_RUNTIME_ID ? normalizedSessionId : "",
      });
      this.emit("task-event", {
        taskId: task.taskId,
        type: "session",
        sessionId: normalizedSessionId,
        sessionRuntimeId: runtime.id,
        sessionKind: runtime.sessionKind || "session",
        supportsSessionResume: runtime.supportsSessionResume === true,
      });
      if (runtime.id === DEFAULT_AGENT_RUNTIME_ID) {
        this.emit("task-event", {
          taskId: task.taskId,
          type: "thread",
          threadId: normalizedSessionId,
        });
      }
    };
    const emitFinalMessage = (text) => {
      const normalizedText = String(text || "").trim();
      if (!normalizedText || normalizedText === runtimeState.lastEmittedFinalMessage) {
        return;
      }

      runtimeState.lastEmittedFinalMessage = normalizedText;
      this.emit("task-event", {
        taskId: task.taskId,
        type: "final_message",
        finalMessage: normalizedText,
      });
    };

    if (launchPlan.initialSessionId || resumeSessionId) {
      emitSession(launchPlan.initialSessionId || resumeSessionId);
    }

    const stdoutReader = readline.createInterface({ input: child.stdout });
    const stderrReader = readline.createInterface({ input: child.stderr });

    stdoutReader.on("line", (line) => {
      if (!line.trim()) {
        return;
      }
      runtimeState.stdoutLines.push(line);
      runtimeState.stdoutLines = runtimeState.stdoutLines.slice(-120);
      try {
        const parsed = JSON.parse(line);
        this.emit("task-event", {
          taskId: task.taskId,
          type: "event",
          event: parsed,
        });
        const runtimeScan = scanStructuredRuntimeEvent(runtime, parsed);
        if (runtimeScan.sessionId) {
          emitSession(runtimeScan.sessionId);
        }
        if (runtimeScan.finalMessage) {
          appendFinalMessage(runtimeState, runtimeScan.finalMessage, {
            append: runtimeScan.appendFinalMessage,
          });
          if (!runtimeScan.appendFinalMessage) {
            emitFinalMessage(runtimeState.finalMessage);
          }
        }
      } catch {
        if (runtime.id === "aider") {
          appendFinalMessage(runtimeState, line, {
            append: true,
          });
        }
        this.emit("task-event", {
          taskId: task.taskId,
          type: "log",
          line,
        });
      }
    });

    stderrReader.on("line", (line) => {
      if (shouldIgnoreStderrLine(line)) {
        return;
      }
      this.emit("task-event", {
        taskId: task.taskId,
        type: "log",
        line,
      });
    });

    child.on("error", (error) => {
      clearTimeout(runtimeTimer);
      this.children.delete(task.taskId);
      this.taskMeta.delete(task.taskId);
      attachmentStage.cleanup();
      this.emit("task-event", {
        taskId: task.taskId,
        type: "status",
        status: "failed",
        error: error.message,
        completedAt: new Date().toISOString(),
      });
      this.emit("task-event", {
        taskId: task.taskId,
        type: "process.exited",
        process: {
          ...taskMeta,
          status: "failed",
          error: error.message,
          completedAt: new Date().toISOString(),
        },
      });
    });

    child.on("close", (code, signal) => {
      clearTimeout(runtimeTimer);
      this.children.delete(task.taskId);
      attachmentStage.cleanup();

      const completedAt = new Date().toISOString();
      if (runtime.id === "opencode" && !runtimeState.sessionId && launchPlan.sessionTitle) {
        const inferredSessionId = inferOpenCodeSessionId(
          launchPlan.command,
          cwd,
          launchPlan.sessionTitle,
        );
        if (inferredSessionId) {
          emitSession(inferredSessionId);
        }
      }

      const completedFinalMessage = fallbackFinalMessage(runtimeState);
      if (code === 0 && completedFinalMessage) {
        emitFinalMessage(completedFinalMessage);
      }

      if (signal === "SIGTERM") {
        const cancelledMeta = updateTaskMeta({
          status: "cancelled",
          completedAt,
        });
        this.taskMeta.delete(task.taskId);
        this.emit("task-event", {
          taskId: task.taskId,
          type: "status",
          status: "cancelled",
          completedAt,
          exitCode: code,
        });
        this.emit("task-event", {
          taskId: task.taskId,
          type: "process.exited",
          process: {
            ...cancelledMeta,
            status: "cancelled",
            exitCode: code,
            completedAt,
          },
        });
        return;
      }

      const exitError = code === 0 ? "" : runtimeExitError(runtime, code);
      const finalMeta = updateTaskMeta({
        status: code === 0 ? "completed" : "failed",
        exitCode: code,
        error: exitError,
        completedAt,
      });
      this.taskMeta.delete(task.taskId);
      this.emit("task-event", {
        taskId: task.taskId,
        type: "status",
        status: code === 0 ? "completed" : "failed",
        completedAt,
        exitCode: code,
        error: exitError,
      });
      this.emit("task-event", {
        taskId: task.taskId,
        type: "process.exited",
        process: {
          ...finalMeta,
          status: code === 0 ? "completed" : "failed",
          exitCode: code,
          error: exitError,
          completedAt,
        },
      });
    });

    return true;
  }

  cancelTask(taskId) {
    const child = this.children.get(taskId);
    if (!child) {
      return false;
    }
    child.kill("SIGTERM");
    return true;
  }
}

function makeDefaultWorkspaces() {
  const home = os.homedir();
  const desktop = path.join(home, "Desktop");
  const candidates = [
    { id: "home", name: "Home", path: home },
    { id: "desktop", name: "Desktop", path: desktop },
    { id: "documents", name: "Documents", path: path.join(home, "Documents") },
    { id: "downloads", name: "Downloads", path: path.join(home, "Downloads") },
    { id: "development", name: "Development", path: path.join(home, "Development") },
    { id: "code", name: "Code", path: path.join(home, "Code") },
    { id: "projects", name: "Projects", path: path.join(home, "Projects") },
    { id: "workspace", name: "Workspace", path: path.join(home, "workspace") },
    { id: "repos", name: "Repos", path: path.join(home, "repos") },
  ];

  const unique = new Map();
  for (const workspace of candidates) {
    if (!pathExists(workspace.path)) {
      continue;
    }
    const resolvedPath = path.resolve(workspace.path);
    if (unique.has(resolvedPath)) {
      continue;
    }
    unique.set(resolvedPath, {
      ...workspace,
      path: resolvedPath,
    });
  }

  return [...unique.values()];
}

module.exports = {
  DEFAULT_AGENT_RUNTIME_ID,
  MAX_LOG_LINES,
  TaskRunner,
  assessTaskRisk,
  buildRuntimeLaunchPlan,
  makeDefaultWorkspaces,
  normalizeSandboxMode,
  resolveCodexCommand,
  resolveInstalledTaskRuntime,
  scanStructuredRuntimeEvent,
};
