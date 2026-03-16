const { EventEmitter } = require("events");
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const { spawn, spawnSync } = require("child_process");

const MAX_LOG_LINES = 250;
const MAX_TASK_RUNTIME_MS = 10 * 60 * 1000;
const MAX_ATTACHMENT_DOWNLOAD_BYTES = 20 * 1024 * 1024;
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

class TaskRunner extends EventEmitter {
  constructor(options = {}) {
    super();
    this.codexCommand = resolveCodexCommand(options.codexCommand);
    this.children = new Map();
    this.taskMeta = new Map();
  }

  getState() {
    const activeTaskIds = [...this.children.keys()];
    return {
      codexCommand: this.codexCommand,
      hasCodexBinary: Boolean(resolveCodexCommand(this.codexCommand)),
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
    const sandboxMode = normalizeSandboxMode(task.sandboxMode);
    const cwd = path.resolve(String(task.cwd || ""));
    const resumeThreadId = String(task.resumeThreadId || "").trim();
    const attachmentStage = await stagePromptMediaAttachments(
      task.taskId,
      task.mediaAttachments,
    );
    const promptText = `${attachmentStage.promptPrefix}${String(task.prompt || "")}`;
    const args = resumeThreadId
      ? [
          "exec",
          "resume",
          "--json",
          "--skip-git-repo-check",
          "-c",
          'approval_policy="never"',
          resumeThreadId,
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
        ];

    this.emit("task-event", {
      taskId: task.taskId,
      type: "status",
      status: "running",
      startedAt: new Date().toISOString(),
    });

    const taskMeta = {
      taskId: task.taskId,
      cwd,
      sandboxMode,
      resumeThreadId,
      promptPreview: String(task.prompt || "").trim().slice(0, 240),
      startedAt: new Date().toISOString(),
      pid: null,
      threadId: resumeThreadId || "",
      status: "running",
    };
    this.taskMeta.set(task.taskId, taskMeta);

    const child = spawn(this.codexCommand, args, {
      cwd,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    taskMeta.pid = child.pid || null;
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
      line: resumeThreadId
        ? `Resuming Codex thread ${resumeThreadId} from ${cwd}.`
        : `Starting Codex in ${cwd} with sandbox ${sandboxMode}.`,
    });
    if (attachmentStage.promptPrefix) {
      this.emit("task-event", {
        taskId: task.taskId,
        type: "log",
        line: "DeskPilot staged media attachments for this prompt.",
      });
    }
    if (resumeThreadId) {
      this.emit("task-event", {
        taskId: task.taskId,
        type: "thread",
        threadId: resumeThreadId,
      });
    }

    const stdoutReader = readline.createInterface({ input: child.stdout });
    const stderrReader = readline.createInterface({ input: child.stderr });

    stdoutReader.on("line", (line) => {
      if (!line.trim()) {
        return;
      }
      try {
        const parsed = JSON.parse(line);
        this.emit("task-event", {
          taskId: task.taskId,
          type: "event",
          event: parsed,
        });

        if (parsed.type === "thread.started") {
          if (this.taskMeta.has(task.taskId)) {
            this.taskMeta.set(task.taskId, {
              ...this.taskMeta.get(task.taskId),
              threadId: parsed.thread_id || "",
            });
          }
          this.emit("task-event", {
            taskId: task.taskId,
            type: "thread",
            threadId: parsed.thread_id || null,
          });
        }

        if (parsed.type === "item.completed" && parsed.item?.type === "agent_message") {
          this.emit("task-event", {
            taskId: task.taskId,
            type: "final_message",
            finalMessage: String(parsed.item.text || "").trim(),
          });
        }
      } catch {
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
      this.taskMeta.delete(task.taskId);
      attachmentStage.cleanup();

      const completedAt = new Date().toISOString();
      if (signal === "SIGTERM") {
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
            ...taskMeta,
            status: "cancelled",
            exitCode: code,
            completedAt,
          },
        });
        return;
      }

      this.emit("task-event", {
        taskId: task.taskId,
        type: "status",
        status: code === 0 ? "completed" : "failed",
        completedAt,
        exitCode: code,
        error: code === 0 ? "" : `Codex exited with code ${code}.`,
      });
      this.emit("task-event", {
        taskId: task.taskId,
        type: "process.exited",
        process: {
          ...taskMeta,
          status: code === 0 ? "completed" : "failed",
          exitCode: code,
          error: code === 0 ? "" : `Codex exited with code ${code}.`,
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
  MAX_LOG_LINES,
  TaskRunner,
  assessTaskRisk,
  makeDefaultWorkspaces,
  normalizeSandboxMode,
  resolveCodexCommand,
};
