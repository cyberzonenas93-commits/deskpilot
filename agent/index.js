const cors = require("cors");
const crypto = require("crypto");
const express = require("express");
const fs = require("fs");
const localtunnel = require("localtunnel");
const os = require("os");
const path = require("path");
const readline = require("readline");
const { spawn } = require("child_process");

const APP = express();
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const CONFIG_PATH = path.join(DATA_DIR, "config.json");
const TASKS_PATH = path.join(DATA_DIR, "tasks.json");
const DEFAULT_PORT = 8787;
const CODEX_BIN = process.env.CODEX_BIN || "/Applications/Codex.app/Contents/Resources/codex";
const MAX_LOG_LINES = 250;
const SHOULD_START_TUNNEL = process.env.CODEX_REMOTE_TUNNEL === "1";

fs.mkdirSync(DATA_DIR, { recursive: true });

function safeReadJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) {
      return fallback;
    }
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function makeDefaultWorkspaces() {
  const home = os.homedir();
  const desktop = path.join(home, "Desktop");
  return [
    {
      id: "desktop",
      name: "Desktop",
      path: desktop,
    },
    {
      id: "gplus",
      name: "GPlus App",
      path: path.join(desktop, "gplus-app-main"),
    },
    {
      id: "eventora",
      name: "Eventora",
      path: path.join(desktop, "eventora_app"),
    },
    {
      id: "codex-remote",
      name: "Codex Remote",
      path: path.join(desktop, "codex-remote"),
    },
  ].filter((workspace) => fs.existsSync(workspace.path));
}

function loadOrCreateConfig() {
  const existing = safeReadJson(CONFIG_PATH, null);
  if (existing) {
    return existing;
  }

  const created = {
    host: "0.0.0.0",
    port: DEFAULT_PORT,
    authToken: crypto.randomBytes(24).toString("hex"),
    codexCommand: CODEX_BIN,
    workspaces: makeDefaultWorkspaces(),
  };
  writeJson(CONFIG_PATH, created);
  return created;
}

const CONFIG = loadOrCreateConfig();

const tasksById = new Map();
const runningChildren = new Map();
const taskQueue = [];
let activeTaskId = null;
let activeTunnel = null;
const networkState = {
  publicUrl: null,
  tunnelStatus: SHOULD_START_TUNNEL ? "starting" : "disabled",
  tunnelError: null,
};

for (const task of safeReadJson(TASKS_PATH, [])) {
  tasksById.set(task.id, task);
}

APP.use(cors());
APP.use(express.json({ limit: "1mb" }));

APP.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    agent: "codex-remote-agent",
    codexCommand: CONFIG.codexCommand,
    hasCodexBinary: fs.existsSync(CONFIG.codexCommand),
    runningTaskId: activeTaskId,
    publicUrl: networkState.publicUrl,
    tunnelStatus: networkState.tunnelStatus,
  });
});

APP.use((request, response, next) => {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, "").trim();
  if (token && token === CONFIG.authToken) {
    next();
    return;
  }

  response.status(401).json({
    error: "Unauthorized",
    message: "Provide a valid bearer token from the desktop agent config.",
  });
});

APP.get("/api/config", (_request, response) => {
  response.json({
    host: CONFIG.host,
    port: CONFIG.port,
    publicUrl: networkState.publicUrl,
    tunnelStatus: networkState.tunnelStatus,
    workspaces: CONFIG.workspaces.filter((workspace) => fs.existsSync(workspace.path)),
  });
});

APP.get("/api/workspaces", (_request, response) => {
  response.json(
    CONFIG.workspaces
      .filter((workspace) => fs.existsSync(workspace.path))
      .map((workspace) => ({
        ...workspace,
        exists: true,
      })),
  );
});

APP.get("/api/tasks", (_request, response) => {
  const tasks = [...tasksById.values()]
    .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
    .map(toTaskSummary);
  response.json(tasks);
});

APP.get("/api/tasks/:taskId", (request, response) => {
  const task = tasksById.get(request.params.taskId);
  if (!task) {
    response.status(404).json({ error: "Task not found." });
    return;
  }
  response.json(task);
});

APP.post("/api/tasks", (request, response) => {
  const prompt = String(request.body?.prompt || "").trim();
  const workspaceId = String(request.body?.workspaceId || "").trim();
  const sandboxMode = normalizeSandboxMode(request.body?.sandboxMode);

  if (!prompt) {
    response.status(400).json({ error: "Prompt is required." });
    return;
  }

  const workspace = CONFIG.workspaces.find((entry) => entry.id === workspaceId);
  if (!workspace || !fs.existsSync(workspace.path)) {
    response.status(400).json({ error: "Pick a valid workspace." });
    return;
  }

  const task = {
    id: crypto.randomUUID(),
    prompt,
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    workspacePath: workspace.path,
    sandboxMode,
    status: "queued",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
    exitCode: null,
    error: null,
    finalMessage: "",
    threadId: null,
    logs: [],
    events: [],
  };

  tasksById.set(task.id, task);
  taskQueue.push(task.id);
  persistTasks();
  pumpQueue();

  response.status(201).json(task);
});

APP.post("/api/tasks/:taskId/cancel", (request, response) => {
  const task = tasksById.get(request.params.taskId);
  if (!task) {
    response.status(404).json({ error: "Task not found." });
    return;
  }

  const child = runningChildren.get(task.id);
  if (child) {
    child.kill("SIGTERM");
    appendLog(task, "Cancellation requested from mobile client.");
    response.json({ ok: true, status: "cancelling" });
    return;
  }

  if (task.status === "queued") {
    task.status = "cancelled";
    task.updatedAt = new Date().toISOString();
    task.completedAt = task.updatedAt;
    const queuedIndex = taskQueue.indexOf(task.id);
    if (queuedIndex >= 0) {
      taskQueue.splice(queuedIndex, 1);
    }
    persistTasks();
    response.json({ ok: true, status: "cancelled" });
    return;
  }

  response.json({ ok: true, status: task.status });
});

function normalizeSandboxMode(value) {
  if (value === "read-only" || value === "danger-full-access") {
    return value;
  }
  return "workspace-write";
}

function toTaskSummary(task) {
  return {
    id: task.id,
    prompt: task.prompt,
    workspaceId: task.workspaceId,
    workspaceName: task.workspaceName,
    sandboxMode: task.sandboxMode,
    status: task.status,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    startedAt: task.startedAt,
    completedAt: task.completedAt,
    exitCode: task.exitCode,
    error: task.error,
    finalMessage: task.finalMessage,
    threadId: task.threadId,
  };
}

function appendLog(task, line) {
  if (!line) {
    return;
  }
  task.logs.push(`[${new Date().toISOString()}] ${line}`);
  if (task.logs.length > MAX_LOG_LINES) {
    task.logs = task.logs.slice(task.logs.length - MAX_LOG_LINES);
  }
  task.updatedAt = new Date().toISOString();
}

function appendEvent(task, event) {
  task.events.push({
    receivedAt: new Date().toISOString(),
    event,
  });
  if (task.events.length > MAX_LOG_LINES) {
    task.events = task.events.slice(task.events.length - MAX_LOG_LINES);
  }
  task.updatedAt = new Date().toISOString();
}

function persistTasks() {
  writeJson(TASKS_PATH, [...tasksById.values()]);
}

function pumpQueue() {
  if (activeTaskId || taskQueue.length === 0) {
    return;
  }

  const nextTaskId = taskQueue.shift();
  if (!nextTaskId) {
    return;
  }

  const task = tasksById.get(nextTaskId);
  if (!task || task.status !== "queued") {
    pumpQueue();
    return;
  }

  runTask(task).finally(() => {
    activeTaskId = null;
    runningChildren.delete(task.id);
    persistTasks();
    pumpQueue();
  });
}

async function runTask(task) {
  activeTaskId = task.id;
  task.status = "running";
  task.startedAt = new Date().toISOString();
  task.updatedAt = task.startedAt;
  appendLog(
    task,
    `Starting Codex task in ${task.workspaceName} with sandbox ${task.sandboxMode}.`,
  );
  persistTasks();

  const args = [
    "exec",
    "--json",
    "--skip-git-repo-check",
    "-c",
    'approval_policy="never"',
    "-s",
    task.sandboxMode,
    "-C",
    task.workspacePath,
    task.prompt,
  ];

  return new Promise((resolve) => {
    const child = spawn(CONFIG.codexCommand, args, {
      cwd: task.workspacePath,
      env: {
        ...process.env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    runningChildren.set(task.id, child);

    const stdoutReader = readline.createInterface({ input: child.stdout });
    const stderrReader = readline.createInterface({ input: child.stderr });

    stdoutReader.on("line", (line) => {
      if (!line.trim()) {
        return;
      }

      try {
        const parsed = JSON.parse(line);
        appendEvent(task, parsed);

        if (parsed.type === "thread.started") {
          task.threadId = parsed.thread_id || task.threadId;
        }

        if (parsed.type === "item.completed" && parsed.item?.type === "agent_message") {
          task.finalMessage = String(parsed.item.text || "").trim();
        }

        if (parsed.type === "turn.completed") {
          appendLog(task, "Turn completed.");
        }
      } catch {
        appendLog(task, line);
      }

      persistTasks();
    });

    stderrReader.on("line", (line) => {
      appendLog(task, line);
      persistTasks();
    });

    child.on("error", (error) => {
      task.status = "failed";
      task.error = error.message;
      task.completedAt = new Date().toISOString();
      task.updatedAt = task.completedAt;
      appendLog(task, `Process error: ${error.message}`);
      persistTasks();
      resolve();
    });

    child.on("close", (code, signal) => {
      task.exitCode = code;
      task.completedAt = new Date().toISOString();
      task.updatedAt = task.completedAt;

      if (signal === "SIGTERM") {
        task.status = "cancelled";
        appendLog(task, "Task cancelled.");
      } else if (code === 0) {
        task.status = "completed";
        appendLog(task, "Task completed successfully.");
      } else {
        task.status = "failed";
        task.error = task.error || `Codex exited with code ${code}.`;
        appendLog(task, task.error);
      }

      persistTasks();
      resolve();
    });
  });
}

function getLanUrls(port) {
  const interfaces = os.networkInterfaces();
  const urls = [];

  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) {
      if (entry.family === "IPv4" && !entry.internal) {
        urls.push(`http://${entry.address}:${port}`);
      }
    }
  }

  return urls;
}

async function startInternetTunnel() {
  if (!SHOULD_START_TUNNEL) {
    return;
  }

  try {
    networkState.tunnelStatus = "starting";
    networkState.tunnelError = null;
    activeTunnel = await localtunnel({ port: CONFIG.port });
    networkState.publicUrl = activeTunnel.url || null;
    networkState.tunnelStatus = networkState.publicUrl ? "ready" : "connected";

    activeTunnel.on("close", () => {
      networkState.tunnelStatus = "closed";
      networkState.publicUrl = null;
    });
  } catch (error) {
    networkState.tunnelStatus = "failed";
    networkState.tunnelError = error.message;
    console.error(`Internet tunnel failed: ${error.message}`);
  }
}

const server = APP.listen(CONFIG.port, CONFIG.host, async () => {
  console.log("");
  console.log("Codex Remote Agent is running.");
  console.log(`Health check: http://127.0.0.1:${CONFIG.port}/api/health`);
  console.log(`Bearer token: ${CONFIG.authToken}`);
  console.log("LAN URLs:");
  for (const url of getLanUrls(CONFIG.port)) {
    console.log(`  ${url}`);
  }
  console.log("");
  console.log(`Config file: ${CONFIG_PATH}`);

  await startInternetTunnel();
  if (networkState.publicUrl) {
    console.log(`Internet URL: ${networkState.publicUrl}`);
  } else if (SHOULD_START_TUNNEL) {
    console.log(`Internet tunnel status: ${networkState.tunnelStatus}`);
  }
});

function shutdown() {
  activeTunnel?.close();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
