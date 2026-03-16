const crypto = require("crypto");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  Notification,
  screen,
  session,
  shell,
} = require("electron");
const localtunnel = require("localtunnel");
const QRCode = require("qrcode");

const {
  DEFAULT_AGENT_RUNTIME_ID,
  TaskRunner,
  assessTaskRisk,
  makeDefaultWorkspaces,
  resolveCodexCommand,
} = require("./lib/task_runner");
const {
  detectAgentRuntimes,
  enrichInstalledApplications,
  listCompatibleAiApplications,
  resolveApplicationTarget,
} = require("./lib/agent_integrations");

let mainWindow = null;
let isQuittingApp = false;

if (!app.isPackaged) {
  app.setPath("userData", path.join(app.getPath("appData"), "deskpilot-desktop-dev"));
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
}

function getStatePath() {
  return path.join(app.getPath("userData"), "deskpilot-state.json");
}

function getWebStoragePaths() {
  const userDataPath = app.getPath("userData");
  return [
    path.join(userDataPath, "IndexedDB"),
    path.join(userDataPath, "Local Storage"),
    path.join(userDataPath, "Session Storage"),
    path.join(userDataPath, "WebStorage"),
    path.join(userDataPath, "Cookies"),
    path.join(userDataPath, "Cookies-journal"),
  ];
}

async function clearLocalWebStorageFiles() {
  for (const targetPath of getWebStoragePaths()) {
    try {
      await fs.promises.rm(targetPath, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failures so DeskPilot can still continue.
    }
  }
}

function loadState() {
  const statePath = getStatePath();
  if (!fs.existsSync(statePath)) {
    return makeDefaultState();
  }

  try {
    const loaded = {
      ...makeDefaultState(),
      ...JSON.parse(fs.readFileSync(statePath, "utf8")),
    };
    return {
      ...loaded,
      security: {
        ...(loaded.security || {}),
        fileAccessMode:
          loaded.security?.fileAccessMode === "workspaces"
            ? "workspaces"
            : "full",
        dangerousActionMode: "allow",
      },
    };
  } catch {
    return makeDefaultState();
  }
}

function saveState() {
  const nextState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(getStatePath()), { recursive: true });
  fs.writeFileSync(getStatePath(), JSON.stringify(nextState, null, 2));
  state = nextState;
}

function makeDefaultState() {
  const platform = process.platform === "darwin" ? "macOS" : process.platform;
  return {
    deviceId: crypto.randomUUID(),
    deviceName: `${os.hostname()} (${platform})`,
    workspaces: makeDefaultWorkspaces(),
    security: {
      fileAccessMode: "full",
      dangerousActionMode: "allow",
    },
    desktopNotifications: true,
    openAtLogin: true,
    runWhenLocked: true,
    codexCommand: resolveCodexCommand(process.env.CODEX_BIN),
    preferredAiApplicationId: "",
    preferredAgentRuntimeId: DEFAULT_AGENT_RUNTIME_ID,
  };
}

function buildLocalStatePayload() {
  const installedApplications = listInstalledApplications();
  const agentRuntimes = detectAgentRuntimes({
    commandOverrides: {
      codex: state.codexCommand,
    },
  });
  return {
    ...state,
    platform: process.platform,
    appVersion: app.getVersion(),
    codexMirror: getCodexMirrorState().status,
    runningCodexProcesses: getCodexMirrorState().processes,
    desktopLiveStream: getDesktopStreamState(),
    installedApplications,
    aiCompatibleApplications: listCompatibleAiApplications(installedApplications),
    agentRuntimes,
    taskRunner: runner.getState(),
  };
}

function resetDesktopIdentity() {
  state = {
    ...state,
    deviceId: crypto.randomUUID(),
  };
  saveState();
  return buildLocalStatePayload();
}

let state = makeDefaultState();
const runner = new TaskRunner({ codexCommand: state.codexCommand });
const activeDevServerSockets = new Map();
const activeEmulatorSessions = new Map();
const activeTerminalSessions = new Map();
let activeDesktopStream = null;
const codexSessionsRoot = path.join(os.homedir(), ".codex", "sessions");
const codexSessionIndexPath = path.join(os.homedir(), ".codex", "session_index.jsonl");
const codexThreadSnapshotCache = new Map();
const CODEX_MIRROR_INTERVAL_MS = 1200;
let codexMirrorTimer = null;
let codexMirrorState = {
  threads: [],
  processes: [],
  status: {
    connected: false,
    threadCount: 0,
    processCount: 0,
    lastSyncedAt: "",
  },
  digest: "",
};

function syncLoginItemPreference() {
  if (app.isPackaged || process.platform === "darwin" || process.platform === "win32") {
    app.setLoginItemSettings({
      openAtLogin: state.openAtLogin !== false,
    });
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 920,
    minWidth: 1100,
    minHeight: 760,
    title: "DeskPilot",
    backgroundColor: "#07131F",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
  mainWindow.webContents.on("did-finish-load", () => {
    mainWindow?.webContents.focus();
  });
  mainWindow.webContents.on("render-process-gone", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.destroy();
      mainWindow = null;
    }
    createWindow();
    focusMainWindow();
  });
  mainWindow.webContents.on("did-fail-load", () => {
    mainWindow?.webContents.reload();
  });
  mainWindow.on("focus", () => {
    mainWindow?.webContents.focus();
  });
  mainWindow.on("close", (event) => {
    if (isQuittingApp) {
      return;
    }

    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return false;
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.focus();
  return true;
}

function resolveDesktopPath(targetPath) {
  const raw = String(targetPath || "").trim();
  if (!raw) {
    return "";
  }

  const unwrapped = raw.replace(/^["'`]+|["'`]+$/g, "");
  if (unwrapped === "~") {
    return os.homedir();
  }
  if (unwrapped.startsWith("~/")) {
    return path.join(os.homedir(), unwrapped.slice(2));
  }
  return path.resolve(unwrapped);
}

function listInstalledApplications() {
  if (process.platform === "darwin") {
    const roots = ["/Applications", path.join(os.homedir(), "Applications")];
    const seen = new Map();

    for (const root of roots) {
      if (!fs.existsSync(root)) {
        continue;
      }
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.endsWith(".app")) {
          continue;
        }
        const appPath = path.join(root, entry.name);
        const name = entry.name.replace(/\.app$/i, "");
        const key = name.toLowerCase();
        if (!seen.has(key)) {
          seen.set(key, {
            id: key,
            name,
            path: appPath,
            platform: "macos",
          });
        }
      }
    }

    return enrichInstalledApplications([...seen.values()]);
  }

  if (process.platform === "win32") {
    return [];
  }

  return [];
}

function launchDesktopApplication(target) {
  const installedApplications = listInstalledApplications();
  const requested =
    typeof target === "string"
      ? String(target || "").trim()
      : String(
          target?.appName ||
            target?.name ||
            target?.applicationId ||
            target?.integrationId ||
            target?.path ||
            "",
        ).trim();
  const resolvedTarget =
    typeof target === "string"
      ? resolveApplicationTarget({ appName: requested }, installedApplications)
      : resolveApplicationTarget(target, installedApplications);
  const requestedPath =
    String(resolvedTarget?.path || (typeof target === "string" ? "" : target?.appPath || target?.path || ""))
      .trim();
  const openPath =
    typeof target === "string"
      ? ""
      : resolveDesktopPath(target?.workspacePath || target?.openPath || "");
  if (!requested) {
    throw new Error("Choose an application first.");
  }
  if (openPath && !fs.existsSync(openPath)) {
    throw new Error(`The workspace path does not exist: ${openPath}`);
  }

  if (process.platform === "darwin") {
    if (requestedPath && fs.existsSync(requestedPath)) {
      const args = ["-a", requestedPath];
      if (openPath) {
        args.push(openPath);
      }
      const result = spawnSync("open", args, {
        encoding: "utf8",
      });
      if (result.status !== 0) {
        const message =
          `${result.stderr || ""}\n${result.stdout || ""}`.trim() ||
          `Could not open ${requested}.`;
        throw new Error(message);
      }
      return {
        name:
          resolvedTarget?.integrationDisplayName ||
          resolvedTarget?.name ||
          path.basename(requestedPath).replace(/\.app$/i, ""),
        path: requestedPath,
        openedPath: openPath,
        integrationId: resolvedTarget?.integrationId || "",
      };
    }

    const normalized = requested.toLowerCase();
    const exactMatch = installedApplications.find((appEntry) => appEntry.id === normalized);
    const looseMatch =
      resolvedTarget ||
      exactMatch ||
      installedApplications.find((appEntry) => appEntry.name.toLowerCase() === normalized) ||
      installedApplications.find((appEntry) => appEntry.name.toLowerCase().includes(normalized));

    const appName = looseMatch?.name || requested;
    const args = ["-a", appName];
    if (openPath) {
      args.push(openPath);
    }
    const result = spawnSync("open", args, {
      encoding: "utf8",
    });
    if (result.status !== 0) {
      const message =
        `${result.stderr || ""}\n${result.stdout || ""}`.trim() ||
        `Could not open ${appName}.`;
      throw new Error(message);
    }
    return {
      name: appName,
      path: looseMatch?.path || "",
      openedPath: openPath,
      integrationId: looseMatch?.integrationId || "",
    };
  }

  if (process.platform === "win32") {
    if (requestedPath && fs.existsSync(requestedPath)) {
      const child = spawn(requestedPath, openPath ? [openPath] : [], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      return {
        name: resolvedTarget?.name || path.basename(requestedPath, path.extname(requestedPath)),
        path: requestedPath,
        openedPath: openPath,
        integrationId: resolvedTarget?.integrationId || "",
      };
    }

    const result = spawnSync("cmd", ["/c", "start", "", requested, ...(openPath ? [openPath] : [])], {
      encoding: "utf8",
      shell: false,
    });
    if (result.status !== 0) {
      const message =
        `${result.stderr || ""}\n${result.stdout || ""}`.trim() ||
        `Could not open ${requested}.`;
      throw new Error(message);
    }
    return {
      name: requested,
      path: "",
      openedPath: openPath,
      integrationId: resolvedTarget?.integrationId || "",
    };
  }

  throw new Error("DeskPilot does not support native app launching on this platform yet.");
}

function emitToRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.webContents.send(channel, payload);
}

function notify(title, body) {
  if (!state.desktopNotifications) {
    return;
  }

  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
}

function runCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: options.encoding ?? "utf8",
    maxBuffer: options.maxBuffer ?? 10 * 1024 * 1024,
    ...options,
  });

  if (result.status === 0) {
    return result;
  }

  const message = `${result.stderr || ""}\n${result.stdout || ""}`.trim() || `${command} failed.`;
  throw new Error(message);
}

function safeParseJson(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function readJsonLines(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return [];
  }

  return fs
    .readFileSync(filePath, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map(safeParseJson)
    .filter(Boolean);
}

function walkFiles(rootDir) {
  if (!fs.existsSync(rootDir)) {
    return [];
  }

  const results = [];
  const queue = [rootDir];
  while (queue.length > 0) {
    const current = queue.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const nextPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        queue.push(nextPath);
      } else if (entry.isFile()) {
        results.push(nextPath);
      }
    }
  }
  return results;
}

function readCodexSessionIndex(limit = 60) {
  return readJsonLines(codexSessionIndexPath)
    .map((entry) => ({
      id: String(entry.id || ""),
      title: String(entry.thread_name || entry.title || entry.id || "").trim(),
      updatedAt: String(entry.updated_at || entry.timestamp || ""),
    }))
    .filter((entry) => entry.id)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
    .slice(0, limit);
}

function mapCodexSessionFiles() {
  const files = walkFiles(codexSessionsRoot).filter((filePath) => filePath.endsWith(".jsonl"));
  const mapping = new Map();
  for (const filePath of files) {
    const match = /([0-9a-f]{8,}-[0-9a-f-]{20,})\.jsonl$/i.exec(filePath);
    if (!match) {
      continue;
    }
    mapping.set(match[1], filePath);
  }
  return mapping;
}

function safeStat(filePath) {
  try {
    return fs.statSync(filePath);
  } catch {
    return null;
  }
}

function collectCodexSessionEntries(limit = 60) {
  const indexedEntries = readCodexSessionIndex(limit * 2);
  const indexedById = new Map(indexedEntries.map((entry) => [entry.id, entry]));
  const sessionFiles = mapCodexSessionFiles();
  const mergedEntries = [];

  for (const [id, sessionPath] of sessionFiles.entries()) {
    const stat = safeStat(sessionPath);
    if (!stat) {
      continue;
    }

    const indexed = indexedById.get(id);
    mergedEntries.push({
      id,
      sessionPath,
      title: String(indexed?.title || id).trim(),
      updatedAt: String(indexed?.updatedAt || stat.mtime.toISOString()),
      updatedAtMs: stat.mtimeMs,
    });
  }

  return mergedEntries
    .sort((a, b) => {
      if (b.updatedAtMs !== a.updatedAtMs) {
        return b.updatedAtMs - a.updatedAtMs;
      }
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    })
    .slice(0, limit);
}

function textFromContent(content) {
  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .map((entry) => {
      if (!entry || typeof entry !== "object") {
        return "";
      }
      if (typeof entry.text === "string") {
        return entry.text;
      }
      return "";
    })
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

function compactText(value, maxLength = 6000) {
  const text = String(value || "").trim();
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 3)}...`;
}

function normalizeCodexEvents(items, eventLimit = 120) {
  const events = [];

  for (const item of items) {
    const timestamp = String(item.timestamp || "");

    if (item.type === "event_msg" && item.payload?.type === "user_message") {
      const text = compactText(item.payload?.message || "", 12000);
      if (text) {
        events.push({
          timestamp,
          type: "user_message",
          role: "user",
          phase: "prompt",
          text,
        });
      }
      continue;
    }

    if (item.type !== "response_item" || !item.payload) {
      continue;
    }

    if (item.payload.type === "message" && item.payload.role === "assistant") {
      const text = compactText(textFromContent(item.payload.content), 12000);
      if (text) {
        events.push({
          timestamp,
          type: item.payload.phase === "commentary" ? "assistant_commentary" : "assistant_message",
          role: "assistant",
          phase: item.payload.phase || "final",
          text,
        });
      }
      continue;
    }

    if (item.payload.type === "function_call") {
      const name = String(item.payload.name || "tool");
      const args = compactText(item.payload.arguments || "", 4000);
      events.push({
        timestamp,
        type: "tool_call",
        role: "tool",
        phase: "call",
        title: name,
        text: args ? `${name}\n${args}` : name,
      });
      continue;
    }

    if (item.payload.type === "function_call_output") {
      const output = compactText(item.payload.output || "", 5000);
      if (output) {
        events.push({
          timestamp,
          type: "tool_output",
          role: "tool",
          phase: "result",
          text: output,
        });
      }
    }
  }

  return events
    .slice(-eventLimit)
    .map((event, index) => ({
      id: `${event.timestamp || "event"}-${index + 1}`,
      ordinal: index + 1,
      ...event,
    }));
}

function readCodexThreadSnapshot(options = {}) {
  const limit = Number.isInteger(options.limit) ? options.limit : 60;
  const eventLimit = Number.isInteger(options.eventLimit) ? options.eventLimit : 120;
  const sessionEntries = collectCodexSessionEntries(limit);

  const threads = [];
  const activeThreadIds = new Set();

  for (const entry of sessionEntries) {
    const stat = safeStat(entry.sessionPath);
    if (!stat) {
      continue;
    }
    activeThreadIds.add(entry.id);

    const cached = codexThreadSnapshotCache.get(entry.id);
    if (
      cached &&
      cached.sessionPath === entry.sessionPath &&
      cached.sessionMtimeMs === stat.mtimeMs &&
      cached.eventLimit === eventLimit
    ) {
      threads.push(cached.thread);
      continue;
    }

    const records = readJsonLines(entry.sessionPath);
    const sessionMeta = records.find(
      (item) => item.type === "session_meta" && item.payload?.id === entry.id,
    );
    const events = normalizeCodexEvents(records, eventLimit);
    const lastAssistantEvent = [...events]
      .reverse()
      .find((event) => event.role === "assistant" && event.text);
    const lastUserEvent = [...events]
      .reverse()
      .find((event) => event.role === "user" && event.text);
    const latestEventTimestamp = [...events]
      .reverse()
      .find((event) => String(event.timestamp || "").trim())?.timestamp;
    const effectiveUpdatedAt =
      String(latestEventTimestamp || "").trim() ||
      String(entry.updatedAt || "").trim() ||
      stat.mtime.toISOString();
    const indexedTitle = String(entry.title || "").trim();
    const effectiveTitle = compactText(
      lastUserEvent?.text ||
        (
          indexedTitle && !/^[0-9a-f]{8,}-[0-9a-f-]{20,}$/i.test(indexedTitle)
            ? indexedTitle
            : entry.id
        ),
      160,
    );

    const thread = {
      id: entry.id,
      title: effectiveTitle,
      updatedAt: effectiveUpdatedAt,
      createdAt: String(sessionMeta?.payload?.timestamp || stat.birthtime.toISOString()),
      cwd: String(sessionMeta?.payload?.cwd || ""),
      source: String(sessionMeta?.payload?.source || ""),
      modelProvider: String(sessionMeta?.payload?.model_provider || ""),
      cliVersion: String(sessionMeta?.payload?.cli_version || ""),
      originator: String(sessionMeta?.payload?.originator || ""),
      sessionPath: entry.sessionPath,
      sessionMtimeMs: stat.mtimeMs,
      eventCount: events.length,
      lastUserMessage: lastUserEvent?.text || "",
      lastAssistantMessage: lastAssistantEvent?.text || "",
      events,
    };
    codexThreadSnapshotCache.set(entry.id, {
      sessionPath: entry.sessionPath,
      sessionMtimeMs: stat.mtimeMs,
      eventLimit,
      thread,
    });
    threads.push(thread);
  }

  for (const threadId of [...codexThreadSnapshotCache.keys()]) {
    if (!activeThreadIds.has(threadId)) {
      codexThreadSnapshotCache.delete(threadId);
    }
  }

  return threads.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

function compactProcessCommand(command, maxLength = 220) {
  const text = String(command || "").trim();
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 3)}...`;
}

function parseProcessLine(line) {
  const match = String(line || "").trim().match(/^(\d+)\s+(\d+)\s+([0-9:\-]+)\s+(.+)$/);
  if (!match) {
    return null;
  }
  return {
    pid: Number.parseInt(match[1], 10),
    ppid: Number.parseInt(match[2], 10),
    runtime: match[3],
    command: match[4],
  };
}

function listCodexProcesses() {
  const trackedTasks =
    typeof runner.listActiveTasks === "function" ? runner.listActiveTasks() : [];
  const trackedByPid = new Map();
  const processes = [];

  for (const task of trackedTasks) {
    const pid = Number(task.pid || 0);
    if (!pid) {
      continue;
    }
    const entry = {
      id: `runner-${task.taskId}`,
      pid,
      ppid: null,
      runtime: "",
      taskId: task.taskId,
      threadId: task.threadId || task.resumeThreadId || "",
      cwd: task.cwd || "",
      sandboxMode: task.sandboxMode || "",
      source: "deskpilot",
      command: compactProcessCommand(
        `${path.basename(state.codexCommand || "codex")} exec ${task.promptPreview || ""}`,
      ),
      startedAt: task.startedAt || "",
      status: task.status || "running",
    };
    trackedByPid.set(pid, entry);
    processes.push(entry);
  }

  try {
    const result = runCommand("ps", ["-axo", "pid=,ppid=,etime=,command="], {
      maxBuffer: 20 * 1024 * 1024,
    });
    const codexName = path.basename(resolveCodexCommand(state.codexCommand))
      .replace(/\.(exe|cmd)$/i, "")
      .toLowerCase();
    const lines = String(result.stdout || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    for (const line of lines) {
      const parsed = parseProcessLine(line);
      if (!parsed) {
        continue;
      }
      const normalizedCommand = parsed.command.toLowerCase();
      const looksLikeCodex =
        normalizedCommand.includes(`/${codexName}`) ||
        normalizedCommand.includes(` ${codexName} `) ||
        normalizedCommand.startsWith(`${codexName} `);
      if (!looksLikeCodex || !/\bexec\b/.test(normalizedCommand)) {
        continue;
      }
      if (trackedByPid.has(parsed.pid)) {
        const tracked = trackedByPid.get(parsed.pid);
        tracked.ppid = parsed.ppid;
        tracked.runtime = parsed.runtime;
        continue;
      }

      processes.push({
        id: `process-${parsed.pid}`,
        pid: parsed.pid,
        ppid: parsed.ppid,
        runtime: parsed.runtime,
        taskId: "",
        threadId: "",
        cwd: "",
        sandboxMode: "",
        source: "system",
        command: compactProcessCommand(parsed.command),
        startedAt: "",
        status: "running",
      });
    }
  } catch {
    // Ignore process listing failures so the mirror can still sync threads.
  }

  return processes.sort((a, b) => {
    if (a.source !== b.source) {
      return a.source === "deskpilot" ? -1 : 1;
    }
    return Number(b.pid || 0) - Number(a.pid || 0);
  });
}

function codexMirrorDigest(snapshot) {
  return JSON.stringify({
    threads: (snapshot.threads || []).map((thread) => [
      thread.id,
      thread.sessionMtimeMs || 0,
      thread.eventCount || 0,
      thread.updatedAt || "",
    ]),
    processes: (snapshot.processes || []).map((process) => [
      process.pid || 0,
      process.taskId || "",
      process.threadId || "",
      process.runtime || "",
      process.command || "",
    ]),
  });
}

function buildCodexMirrorSnapshot(options = {}) {
  const threadLimit = Number.isInteger(options.threadLimit)
    ? options.threadLimit
    : Number.isInteger(options.limit)
    ? options.limit
    : 200;
  const eventLimit = Number.isInteger(options.eventLimit) ? options.eventLimit : 140;
  const threads = readCodexThreadSnapshot({
    limit: threadLimit,
    eventLimit,
  });
  const processes = listCodexProcesses();
  const lastSyncedAt = new Date().toISOString();
  return {
    threads,
    processes,
    status: {
      connected: true,
      threadCount: threads.length,
      processCount: processes.length,
      lastSyncedAt,
    },
  };
}

function getCodexMirrorState() {
  if (!codexMirrorState.status?.lastSyncedAt) {
    codexMirrorState = {
      ...buildCodexMirrorSnapshot(),
      digest: "",
    };
    codexMirrorState.digest = codexMirrorDigest(codexMirrorState);
  }
  return {
    threads: codexMirrorState.threads,
    processes: codexMirrorState.processes,
    status: codexMirrorState.status,
  };
}

function syncCodexMirror(force = false) {
  const snapshot = buildCodexMirrorSnapshot();
  const digest = codexMirrorDigest(snapshot);
  if (!force && digest === codexMirrorState.digest) {
    return {
      changed: false,
      snapshot: getCodexMirrorState(),
    };
  }

  codexMirrorState = {
    ...snapshot,
    digest,
  };
  emitToRenderer("codex-mirror-event", snapshot);
  return {
    changed: true,
    snapshot,
  };
}

function startCodexMirror() {
  if (codexMirrorTimer) {
    clearInterval(codexMirrorTimer);
  }
  syncCodexMirror(true);
  codexMirrorTimer = setInterval(() => {
    try {
      syncCodexMirror(false);
    } catch {
      // Ignore transient Codex mirror failures.
    }
  }, CODEX_MIRROR_INTERVAL_MS);
}

function stopCodexMirror() {
  if (codexMirrorTimer) {
    clearInterval(codexMirrorTimer);
    codexMirrorTimer = null;
  }
}

function runAppleScript(lines) {
  const args = [];
  for (const line of lines) {
    args.push("-e", line);
  }
  const result = spawnSync("osascript", args, {
    encoding: "utf8",
  });

  if (result.status === 0) {
    return result.stdout?.trim() || "";
  }

  const message = `${result.stderr || ""}\n${result.stdout || ""}`.trim() || "AppleScript execution failed.";
  throw new Error(message);
}

async function createVisibleCodexThread() {
  await shell.openExternal("codex://");

  const activateResult = spawnSync("open", ["-a", "Codex"], {
    encoding: "utf8",
  });
  if (activateResult.status !== 0) {
    const message =
      `${activateResult.stderr || ""}\n${activateResult.stdout || ""}`.trim() ||
      "Could not launch the Codex desktop app.";
    throw new Error(message);
  }

  try {
    runAppleScript([
      'tell application "Codex" to activate',
      "delay 0.4",
      'tell application "System Events" to keystroke "n" using command down',
    ]);
  } catch (error) {
    const message = String(error?.message || error);
    if (
      /assistive access|send keystrokes|not allowed/i.test(message)
    ) {
      throw new Error(
        "DeskPilot needs macOS Accessibility permission to visibly create a Codex thread. Enable DeskPilot or osascript in System Settings > Privacy & Security > Accessibility, then try again.",
      );
    }
    throw new Error(`DeskPilot could not trigger Codex's New Thread shortcut: ${message}`);
  }

  return true;
}

function ensureTmpDir() {
  const dir = path.join(app.getPath("temp"), "deskpilot-emulator");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function captureDesktopFrame() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const displaySize = primaryDisplay?.size || { width: 1440, height: 900 };
  const maxWidth = 720;
  const scale = Math.min(1, maxWidth / Math.max(displaySize.width || maxWidth, 1));
  const thumbnailSize = {
    width: Math.max(320, Math.round(displaySize.width * scale)),
    height: Math.max(180, Math.round(displaySize.height * scale)),
  };
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize,
    fetchWindowIcons: false,
  });

  const preferredSource =
    sources.find((source) => String(source.display_id || "") === String(primaryDisplay?.id || "")) ||
    sources[0];
  if (!preferredSource || preferredSource.thumbnail.isEmpty()) {
    throw new Error("DeskPilot could not capture the desktop preview.");
  }

  const image = preferredSource.thumbnail;
  const imageSize = image.getSize();
  const jpg = image.toJPEG(58);
  return {
    width: imageSize.width,
    height: imageSize.height,
    frameDataUrl: `data:image/jpeg;base64,${jpg.toString("base64")}`,
  };
}

function escapeAndroidText(value) {
  return String(value || "")
    .replace(/%/g, "%25")
    .replace(/ /g, "%s")
    .replace(/&/g, "\\&")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/</g, "\\<")
    .replace(/>/g, "\\>")
    .replace(/"/g, '\\"')
    .replace(/'/g, "\\'");
}

function parseAndroidTargets() {
  try {
    const result = runCommand("adb", ["devices", "-l"]);
    return String(result.stdout || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(1)
      .map((line) => {
        const parts = line.split(/\s+/);
        const id = parts[0];
        const stateValue = parts[1];
        if (!id || stateValue !== "device") {
          return null;
        }
        const meta = Object.fromEntries(
          parts.slice(2).map((entry) => {
            const [key, ...rest] = entry.split(":");
            return [key, rest.join(":")];
          }),
        );
        return {
          id,
          platform: "android",
          name: meta.model || meta.device || id,
          state: "Booted",
          supportsTouch: true,
          supportsText: true,
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function parseIosSimulatorTargets() {
  try {
    const result = runCommand("xcrun", ["simctl", "list", "devices", "--json"]);
    const parsed = JSON.parse(String(result.stdout || "{}"));
    const entries = [];
    for (const runtimeDevices of Object.values(parsed.devices || {})) {
      for (const device of runtimeDevices || []) {
        entries.push({
          id: device.udid,
          platform: "ios-simulator",
          name: device.name,
          state: device.state,
          supportsTouch: false,
          supportsText: false,
        });
      }
    }
    return entries;
  } catch {
    return [];
  }
}

function listEmulatorTargets() {
  return [...parseAndroidTargets(), ...parseIosSimulatorTargets()];
}

function isAndroidTargetAvailable(serial) {
  return parseAndroidTargets().some((target) => target.id === serial);
}

function isIosSimulatorBooted(udid) {
  return parseIosSimulatorTargets().some(
    (target) => target.id === udid && String(target.state || "").toLowerCase() === "booted",
  );
}

function getAndroidFrameSize(serial) {
  try {
    const result = runCommand("adb", ["-s", serial, "shell", "wm", "size"]);
    const match = String(result.stdout || "").match(/Physical size:\s*(\d+)x(\d+)/i);
    if (!match) {
      return { width: 1080, height: 2400 };
    }
    return {
      width: Number.parseInt(match[1], 10),
      height: Number.parseInt(match[2], 10),
    };
  } catch {
    return { width: 1080, height: 2400 };
  }
}

function captureAndroidFrame(session) {
  const tmpDir = ensureTmpDir();
  const pngPath = path.join(tmpDir, `${session.id}.png`);
  const jpgPath = path.join(tmpDir, `${session.id}.jpg`);
  const capture = runCommand(
    "adb",
    ["-s", session.targetId, "exec-out", "screencap", "-p"],
    { encoding: null },
  );
  fs.writeFileSync(pngPath, capture.stdout);
  runCommand("sips", [
    "-Z",
    "420",
    "--setProperty",
    "format",
    "jpeg",
    "--setProperty",
    "formatOptions",
    "55",
    pngPath,
    "--out",
    jpgPath,
  ]);
  const jpg = fs.readFileSync(jpgPath);
  const size = getAndroidFrameSize(session.targetId);
  return {
    width: size.width,
    height: size.height,
    frameDataUrl: `data:image/jpeg;base64,${jpg.toString("base64")}`,
  };
}

function bootIosSimulator(udid) {
  try {
    runCommand("xcrun", ["simctl", "boot", udid]);
  } catch (error) {
    if (!/Unable to boot device in current state: Booted/i.test(String(error.message || error))) {
      throw error;
    }
  }
}

function openIosSimulatorApp(udid) {
  try {
    runCommand("open", ["-a", "Simulator", "--args", "-CurrentDeviceUDID", udid]);
  } catch {
    // Best effort.
  }
}

function captureIosSimulatorFrame(session) {
  if (!isIosSimulatorBooted(session.targetId)) {
    throw new Error("The iOS simulator was closed or shut down on the desktop.");
  }
  const tmpDir = ensureTmpDir();
  const pngPath = path.join(tmpDir, `${session.id}.png`);
  const jpgPath = path.join(tmpDir, `${session.id}.jpg`);
  runCommand("xcrun", ["simctl", "io", session.targetId, "screenshot", pngPath]);
  runCommand("sips", [
    "-Z",
    "420",
    "--setProperty",
    "format",
    "jpeg",
    "--setProperty",
    "formatOptions",
    "55",
    pngPath,
    "--out",
    jpgPath,
  ]);
  const jpg = fs.readFileSync(jpgPath);
  const probe = runCommand("sips", ["-g", "pixelWidth", "-g", "pixelHeight", pngPath]);
  const widthMatch = String(probe.stdout || "").match(/pixelWidth:\s*(\d+)/i);
  const heightMatch = String(probe.stdout || "").match(/pixelHeight:\s*(\d+)/i);
  return {
    width: widthMatch ? Number.parseInt(widthMatch[1], 10) : 1179,
    height: heightMatch ? Number.parseInt(heightMatch[1], 10) : 2556,
    frameDataUrl: `data:image/jpeg;base64,${jpg.toString("base64")}`,
  };
}

function emitEmulatorEvent(payload) {
  emitToRenderer("emulator-event", payload);
}

function emitDesktopStreamEvent(payload) {
  emitToRenderer("desktop-stream-event", payload);
}

function emitTerminalEvent(payload) {
  emitToRenderer("terminal-event", payload);
}

function trimTerminalTranscript(value, maxChars = 120000) {
  const text = String(value || "");
  if (text.length <= maxChars) {
    return text;
  }

  const trimmed = text.slice(text.length - maxChars);
  const newlineIndex = trimmed.indexOf("\n");
  return newlineIndex >= 0 ? trimmed.slice(newlineIndex + 1) : trimmed;
}

function terminalPreviewFromTranscript(transcript) {
  const lines = String(transcript || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return "";
  }
  return lines[lines.length - 1].slice(0, 220);
}

function serializeTerminalSession(session) {
  return {
    id: session.id,
    ownerUid: session.ownerUid,
    desktopDeviceId: session.desktopDeviceId,
    threadId: session.threadId || "",
    threadTitle: session.threadTitle || "",
    title: session.title,
    workspacePath: session.workspacePath,
    workspaceName: session.workspaceName,
    shell: session.shell,
    status: session.status,
    transcript: session.transcript || "",
    preview: session.preview || "",
    exitCode: typeof session.exitCode === "number" ? session.exitCode : null,
    closeReason: session.closeReason || "",
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    closedAt: session.closedAt || "",
  };
}

function buildTerminalSpawnSpec() {
  if (process.platform === "win32") {
    const shellCommand = process.env.COMSPEC || "cmd.exe";
    return {
      command: shellCommand,
      args: [],
      shellLabel: path.basename(shellCommand),
    };
  }

  const shellCommand = process.env.SHELL || "/bin/zsh";
  const scriptCommand = process.platform === "darwin" ? "/usr/bin/script" : "script";
  if (fs.existsSync(scriptCommand) || scriptCommand === "script") {
    return {
      command: scriptCommand,
      args: ["-q", "/dev/null", shellCommand, "-l"],
      shellLabel: path.basename(shellCommand),
    };
  }

  return {
    command: shellCommand,
    args: ["-l"],
    shellLabel: path.basename(shellCommand),
  };
}

function pushTerminalTranscript(session, chunk) {
  const text = Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk || "");
  if (!text) {
    return;
  }

  session.transcript = trimTerminalTranscript(`${session.transcript || ""}${text}`);
  session.preview = terminalPreviewFromTranscript(session.transcript);
  session.updatedAt = new Date().toISOString();
  emitTerminalEvent({
    type: "updated",
    session: serializeTerminalSession(session),
  });
}

async function startTerminalSession(options = {}) {
  const terminalId = String(options.terminalId || crypto.randomUUID());
  const existing = activeTerminalSessions.get(terminalId);
  if (existing) {
    return serializeTerminalSession(existing);
  }

  const ownerUid = String(options.ownerUid || "");
  const desktopDeviceId = String(options.desktopDeviceId || state.deviceId);
  const workspacePath = resolveDesktopPath(options.workspacePath || options.cwd || "");
  const workspaceName =
    String(options.workspaceName || "").trim() ||
    path.basename(workspacePath || "") ||
    "Workspace";
  const threadId = String(options.threadId || "").trim();
  const threadTitle = String(options.threadTitle || "").trim();
  const title =
    String(options.title || "").trim() ||
    (threadTitle ? `${threadTitle} terminal` : `${workspaceName} terminal`);

  if (!workspacePath || !fs.existsSync(workspacePath)) {
    throw new Error(`The terminal working directory does not exist: ${workspacePath}`);
  }

  const spawnSpec = buildTerminalSpawnSpec();
  const child = spawn(spawnSpec.command, spawnSpec.args, {
    cwd: workspacePath,
    env: {
      ...process.env,
      TERM: process.env.TERM || "xterm-256color",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const createdAt = new Date().toISOString();
  const session = {
    id: terminalId,
    ownerUid,
    desktopDeviceId,
    threadId,
    threadTitle,
    title,
    workspacePath,
    workspaceName,
    shell: spawnSpec.shellLabel,
    status: "active",
    transcript: "",
    preview: "",
    exitCode: null,
    closeReason: "",
    ended: false,
    createdAt,
    updatedAt: createdAt,
    closedAt: "",
    child,
  };

  activeTerminalSessions.set(terminalId, session);
  pushTerminalTranscript(
    session,
    `[DeskPilot] Attached terminal to ${title}\n[DeskPilot] Working directory: ${workspacePath}\n\n`,
  );

  child.stdout.on("data", (chunk) => {
    pushTerminalTranscript(session, chunk);
  });
  child.stderr.on("data", (chunk) => {
    pushTerminalTranscript(session, chunk);
  });
  child.on("error", (error) => {
    if (session.ended) {
      return;
    }
    session.ended = true;
    session.status = "error";
    session.closeReason = String(error?.message || error);
    session.updatedAt = new Date().toISOString();
    session.closedAt = session.updatedAt;
    emitTerminalEvent({
      type: "stopped",
      session: serializeTerminalSession(session),
    });
    activeTerminalSessions.delete(session.id);
  });
  child.on("exit", (code, signal) => {
    if (session.ended) {
      return;
    }
    session.ended = true;
    session.status = session.status === "stopped" ? "stopped" : "exited";
    session.exitCode = typeof code === "number" ? code : null;
    session.closeReason =
      session.closeReason ||
      (signal
        ? `Terminal ended with signal ${signal}.`
        : typeof code === "number"
        ? `Terminal exited with code ${code}.`
        : "Terminal session ended.");
    session.updatedAt = new Date().toISOString();
    session.closedAt = session.updatedAt;
    emitTerminalEvent({
      type: "stopped",
      session: serializeTerminalSession(session),
    });
    activeTerminalSessions.delete(session.id);
  });

  emitTerminalEvent({
    type: "started",
    session: serializeTerminalSession(session),
  });

  return serializeTerminalSession(session);
}

function listActiveTerminalSessions() {
  return [...activeTerminalSessions.values()].map((session) => serializeTerminalSession(session));
}

async function sendTerminalInput(options = {}) {
  const session = activeTerminalSessions.get(String(options.terminalId || ""));
  if (!session) {
    throw new Error("That terminal session is not active anymore.");
  }

  const input = String(options.input || options.text || "");
  if (!input) {
    return serializeTerminalSession(session);
  }

  const payload = input.endsWith("\n") ? input : `${input}\n`;
  session.child.stdin.write(payload);
  pushTerminalTranscript(session, `$ ${input}\n`);
  return serializeTerminalSession(session);
}

async function stopTerminalSession(terminalId, reason = "Stopped from DeskPilot.") {
  const session = activeTerminalSessions.get(String(terminalId || ""));
  if (!session) {
    return false;
  }

  if (session.ended) {
    activeTerminalSessions.delete(session.id);
    return true;
  }

  session.ended = true;
  session.status = "stopped";
  session.closeReason = reason;
  session.updatedAt = new Date().toISOString();
  session.closedAt = session.updatedAt;

  if (!session.child.killed) {
    session.child.kill("SIGTERM");
  }

  emitTerminalEvent({
    type: "stopped",
    session: serializeTerminalSession(session),
  });
  activeTerminalSessions.delete(session.id);
  return true;
}

async function refreshDesktopStream() {
  if (!activeDesktopStream || activeDesktopStream.capturing) {
    return activeDesktopStream
      ? {
          id: activeDesktopStream.id,
          ownerUid: activeDesktopStream.ownerUid,
          desktopDeviceId: activeDesktopStream.desktopDeviceId,
          status: activeDesktopStream.status,
          frameWidth: activeDesktopStream.width,
          frameHeight: activeDesktopStream.height,
          frameDataUrl: activeDesktopStream.lastFrame,
          error: activeDesktopStream.error,
          createdAt: activeDesktopStream.createdAt,
          updatedAt: activeDesktopStream.updatedAt,
        }
      : null;
  }

  activeDesktopStream.capturing = true;
  try {
    const frame = await captureDesktopFrame();
    activeDesktopStream.status = "active";
    activeDesktopStream.error = "";
    activeDesktopStream.lastFrame = frame.frameDataUrl;
    activeDesktopStream.width = frame.width;
    activeDesktopStream.height = frame.height;
    activeDesktopStream.updatedAt = new Date().toISOString();
    emitDesktopStreamEvent({
      type: "frame",
      stream: {
        id: activeDesktopStream.id,
        ownerUid: activeDesktopStream.ownerUid,
        desktopDeviceId: activeDesktopStream.desktopDeviceId,
        status: "active",
        frameWidth: frame.width,
        frameHeight: frame.height,
        frameDataUrl: frame.frameDataUrl,
        createdAt: activeDesktopStream.createdAt,
        updatedAt: activeDesktopStream.updatedAt,
      },
    });
  } catch (error) {
    activeDesktopStream.status = "error";
    activeDesktopStream.error = String(error.message || error);
    activeDesktopStream.updatedAt = new Date().toISOString();
    emitDesktopStreamEvent({
      type: "error",
      stream: {
        id: activeDesktopStream.id,
        ownerUid: activeDesktopStream.ownerUid,
        desktopDeviceId: activeDesktopStream.desktopDeviceId,
        status: "error",
        error: activeDesktopStream.error,
        createdAt: activeDesktopStream.createdAt,
        updatedAt: activeDesktopStream.updatedAt,
      },
    });
  } finally {
    if (activeDesktopStream) {
      activeDesktopStream.capturing = false;
    }
  }

  return {
    id: activeDesktopStream.id,
    ownerUid: activeDesktopStream.ownerUid,
    desktopDeviceId: activeDesktopStream.desktopDeviceId,
    status: activeDesktopStream.status,
    frameWidth: activeDesktopStream.width,
    frameHeight: activeDesktopStream.height,
    frameDataUrl: activeDesktopStream.lastFrame,
    error: activeDesktopStream.error,
    createdAt: activeDesktopStream.createdAt,
    updatedAt: activeDesktopStream.updatedAt,
  };
}

async function startDesktopStream(options = {}) {
  if (activeDesktopStream) {
    await refreshDesktopStream();
    return {
      id: activeDesktopStream.id,
      ownerUid: activeDesktopStream.ownerUid,
      desktopDeviceId: activeDesktopStream.desktopDeviceId,
      status: activeDesktopStream.status,
      frameWidth: activeDesktopStream.width,
      frameHeight: activeDesktopStream.height,
      frameDataUrl: activeDesktopStream.lastFrame,
      error: activeDesktopStream.error,
      createdAt: activeDesktopStream.createdAt,
      updatedAt: activeDesktopStream.updatedAt,
    };
  }

  activeDesktopStream = {
    id: crypto.randomUUID(),
    ownerUid: String(options.ownerUid || ""),
    desktopDeviceId: String(options.desktopDeviceId || state.deviceId),
    status: "active",
    width: null,
    height: null,
    lastFrame: null,
    error: "",
    capturing: false,
    timer: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  emitDesktopStreamEvent({
    type: "started",
    stream: {
      id: activeDesktopStream.id,
      ownerUid: activeDesktopStream.ownerUid,
      desktopDeviceId: activeDesktopStream.desktopDeviceId,
      status: "active",
      createdAt: activeDesktopStream.createdAt,
      updatedAt: activeDesktopStream.updatedAt,
    },
  });

  await refreshDesktopStream();
  activeDesktopStream.timer = setInterval(() => {
    refreshDesktopStream().catch(() => {});
  }, 2000);

  return {
    id: activeDesktopStream.id,
    ownerUid: activeDesktopStream.ownerUid,
    desktopDeviceId: activeDesktopStream.desktopDeviceId,
    status: activeDesktopStream.status,
    frameWidth: activeDesktopStream.width,
    frameHeight: activeDesktopStream.height,
    frameDataUrl: activeDesktopStream.lastFrame,
    error: activeDesktopStream.error,
    createdAt: activeDesktopStream.createdAt,
    updatedAt: activeDesktopStream.updatedAt,
  };
}

async function stopDesktopStream(reason = "Stopped from DeskPilot.") {
  if (!activeDesktopStream) {
    return false;
  }

  const stream = activeDesktopStream;
  if (stream.timer) {
    clearInterval(stream.timer);
  }
  activeDesktopStream = null;
  emitDesktopStreamEvent({
    type: "stopped",
    stream: {
      id: stream.id,
      ownerUid: stream.ownerUid,
      desktopDeviceId: stream.desktopDeviceId,
      status: "stopped",
      closeReason: reason,
      createdAt: stream.createdAt,
      updatedAt: new Date().toISOString(),
    },
  });
  return true;
}

function getDesktopStreamState() {
  if (!activeDesktopStream) {
    return null;
  }

  return {
    id: activeDesktopStream.id,
    ownerUid: activeDesktopStream.ownerUid,
    desktopDeviceId: activeDesktopStream.desktopDeviceId,
    status: activeDesktopStream.status,
    frameWidth: activeDesktopStream.width,
    frameHeight: activeDesktopStream.height,
    frameDataUrl: activeDesktopStream.lastFrame,
    error: activeDesktopStream.error,
    createdAt: activeDesktopStream.createdAt,
    updatedAt: activeDesktopStream.updatedAt,
  };
}

async function refreshEmulatorSession(sessionId) {
  const session = activeEmulatorSessions.get(sessionId);
  if (!session || session.capturing) {
    return;
  }

  const stillAvailable =
    session.platform === "android"
      ? isAndroidTargetAvailable(session.targetId)
      : isIosSimulatorBooted(session.targetId);

  if (!stillAvailable) {
    await stopEmulatorSession(
      session.id,
      `${session.targetName || "This emulator"} was closed on the desktop.`,
    );
    return;
  }

  session.capturing = true;
  try {
    const frame =
      session.platform === "android"
        ? captureAndroidFrame(session)
        : captureIosSimulatorFrame(session);
    session.lastFrame = frame.frameDataUrl;
    session.width = frame.width;
    session.height = frame.height;
    session.updatedAt = new Date().toISOString();
    emitEmulatorEvent({
      type: "frame",
      session: {
        id: session.id,
        desktopDeviceId: session.desktopDeviceId,
        ownerUid: session.ownerUid,
        targetId: session.targetId,
        targetName: session.targetName,
        platform: session.platform,
        status: "active",
        supportsTouch: session.supportsTouch,
        supportsText: session.supportsText,
        frameWidth: frame.width,
        frameHeight: frame.height,
        frameDataUrl: frame.frameDataUrl,
        updatedAt: session.updatedAt,
        createdAt: session.createdAt,
      },
    });
  } catch (error) {
    session.status = "error";
    session.error = String(error.message || error);
    emitEmulatorEvent({
      type: "error",
      session: {
        id: session.id,
        desktopDeviceId: session.desktopDeviceId,
        ownerUid: session.ownerUid,
        targetId: session.targetId,
        targetName: session.targetName,
        platform: session.platform,
        status: "error",
        supportsTouch: session.supportsTouch,
        supportsText: session.supportsText,
        error: session.error,
        updatedAt: new Date().toISOString(),
        createdAt: session.createdAt,
      },
    });
  } finally {
    session.capturing = false;
  }
}

async function startEmulatorSession(options = {}) {
  const platform = String(options.platform || "");
  const targetId = String(options.targetId || "");
  const ownerUid = String(options.ownerUid || "");
  const desktopDeviceId = String(options.desktopDeviceId || "");
  if (!platform || !targetId || !ownerUid || !desktopDeviceId) {
    throw new Error("Emulator session is missing its routing information.");
  }

  const existing = [...activeEmulatorSessions.values()].find(
    (session) => session.platform === platform && session.targetId === targetId,
  );
  if (existing) {
    await refreshEmulatorSession(existing.id);
    return {
      id: existing.id,
      platform: existing.platform,
      targetId: existing.targetId,
      targetName: existing.targetName,
      status: existing.status,
      supportsTouch: existing.supportsTouch,
      supportsText: existing.supportsText,
      frameWidth: existing.width,
      frameHeight: existing.height,
      frameDataUrl: existing.lastFrame,
      createdAt: existing.createdAt,
      updatedAt: existing.updatedAt,
    };
  }

  const targets = listEmulatorTargets();
  const target = targets.find((entry) => entry.id === targetId && entry.platform === platform);
  if (!target) {
    throw new Error("That emulator target is no longer available on this desktop.");
  }

  if (platform === "ios-simulator") {
    bootIosSimulator(targetId);
    openIosSimulatorApp(targetId);
  }

  const sessionId = crypto.randomUUID();
  const session = {
    id: sessionId,
    ownerUid,
    desktopDeviceId,
    platform,
    targetId,
    targetName: target.name,
    supportsTouch: platform === "android",
    supportsText: platform === "android",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "active",
    width: null,
    height: null,
    lastFrame: null,
    error: "",
    timer: null,
    capturing: false,
  };
  activeEmulatorSessions.set(sessionId, session);

  emitEmulatorEvent({
    type: "started",
    session: {
      id: session.id,
      ownerUid,
      desktopDeviceId,
      platform,
      targetId,
      targetName: target.name,
      supportsTouch: session.supportsTouch,
      supportsText: session.supportsText,
      status: "active",
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    },
  });

  await refreshEmulatorSession(sessionId);
  session.timer = setInterval(() => {
    refreshEmulatorSession(sessionId).catch(() => {});
  }, 1800);

  return {
    id: session.id,
    platform,
    targetId,
    targetName: target.name,
    status: session.status,
    supportsTouch: session.supportsTouch,
    supportsText: session.supportsText,
    frameWidth: session.width,
    frameHeight: session.height,
    frameDataUrl: session.lastFrame,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

async function stopEmulatorSession(sessionId, reason = "Stopped from DeskPilot.") {
  const session = activeEmulatorSessions.get(String(sessionId || ""));
  if (!session) {
    return false;
  }
  if (session.timer) {
    clearInterval(session.timer);
  }
  activeEmulatorSessions.delete(session.id);
  emitEmulatorEvent({
    type: "stopped",
    session: {
      id: session.id,
      ownerUid: session.ownerUid,
      desktopDeviceId: session.desktopDeviceId,
      platform: session.platform,
      targetId: session.targetId,
      targetName: session.targetName,
      status: "stopped",
      supportsTouch: session.supportsTouch,
      supportsText: session.supportsText,
      closeReason: reason,
      updatedAt: new Date().toISOString(),
      createdAt: session.createdAt,
    },
  });
  return true;
}

function listActiveEmulatorSessions() {
  return [...activeEmulatorSessions.values()].map((session) => ({
    id: session.id,
    platform: session.platform,
    targetId: session.targetId,
    targetName: session.targetName,
    status: session.status,
    supportsTouch: session.supportsTouch,
    supportsText: session.supportsText,
    frameWidth: session.width,
    frameHeight: session.height,
    frameDataUrl: session.lastFrame,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  }));
}

function sendAndroidKey(serial, keyName) {
  const mapping = {
    back: "4",
    home: "3",
    app_switch: "187",
    enter: "66",
  };
  const code = mapping[keyName];
  if (!code) {
    throw new Error(`Unsupported Android emulator key: ${keyName}`);
  }
  runCommand("adb", ["-s", serial, "shell", "input", "keyevent", code]);
}

async function sendEmulatorControl(options = {}) {
  const session = activeEmulatorSessions.get(String(options.sessionId || ""));
  if (!session) {
    throw new Error("Emulator session is not active anymore.");
  }

  if (session.platform !== "android") {
    throw new Error("Direct control is currently available for Android emulator sessions on this desktop.");
  }

  const serial = session.targetId;
  const type = String(options.type || "");
  if (type === "tap") {
    runCommand("adb", [
      "-s",
      serial,
      "shell",
      "input",
      "tap",
      String(Math.round(Number(options.x || 0))),
      String(Math.round(Number(options.y || 0))),
    ]);
  } else if (type === "key") {
    sendAndroidKey(serial, String(options.key || ""));
  } else if (type === "text") {
    runCommand("adb", [
      "-s",
      serial,
      "shell",
      "input",
      "text",
      escapeAndroidText(String(options.text || "")),
    ]);
  } else if (type === "refresh") {
    await refreshEmulatorSession(session.id);
    return true;
  } else {
    throw new Error(`Unsupported emulator control: ${type}`);
  }

  await refreshEmulatorSession(session.id);
  return true;
}

function parsePort(value) {
  const port = Number.parseInt(String(value || ""), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Enter a valid local port between 1 and 65535.");
  }
  return port;
}

function waitForLocalPort(port, host = "127.0.0.1", timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      if (error) {
        reject(error);
      } else {
        resolve(true);
      }
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish());
    socket.once("timeout", () => {
      finish(new Error(`Nothing is listening on ${host}:${port}. Start the dev server first.`));
    });
    socket.once("error", () => {
      finish(new Error(`Nothing is listening on ${host}:${port}. Start the dev server first.`));
    });
    socket.connect(port, host);
  });
}

function listDevServerSockets() {
  return [...activeDevServerSockets.entries()].map(([socketId, entry]) => ({
    id: socketId,
    port: entry.port,
    host: entry.host,
    url: entry.url,
    provider: entry.provider,
    createdAt: entry.createdAt,
    status: "active",
  }));
}

async function openDevServerSocket(options = {}) {
  const port = parsePort(options.port ?? 3000);
  const host = String(options.host || "127.0.0.1");

  for (const [existingId, existing] of activeDevServerSockets.entries()) {
    if (existing.port === port && existing.host === host) {
      return {
        id: existingId,
        port: existing.port,
        host: existing.host,
        url: existing.url,
        provider: existing.provider,
        createdAt: existing.createdAt,
        status: "active",
      };
    }
  }

  await waitForLocalPort(port, host);

  const tunnel = await localtunnel({
    port,
    host: "https://localtunnel.me",
  });

  const socketId = crypto.randomUUID();
  const entry = {
    id: socketId,
    port,
    host,
    url: tunnel.url,
    provider: "localtunnel",
    createdAt: new Date().toISOString(),
    tunnel,
  };

  tunnel.on("close", () => {
    activeDevServerSockets.delete(socketId);
    emitToRenderer("dev-socket-event", {
      type: "closed",
      socket: {
        id: socketId,
        port,
        host,
        url: tunnel.url,
        provider: "localtunnel",
        status: "closed",
      },
    });
  });

  activeDevServerSockets.set(socketId, entry);
  emitToRenderer("dev-socket-event", {
    type: "opened",
    socket: {
      id: socketId,
      port,
      host,
      url: tunnel.url,
      provider: "localtunnel",
      createdAt: entry.createdAt,
      status: "active",
    },
  });

  return {
    id: socketId,
    port,
    host,
    url: tunnel.url,
    provider: "localtunnel",
    createdAt: entry.createdAt,
    status: "active",
  };
}

async function closeDevServerSocket(socketId) {
  const entry = activeDevServerSockets.get(String(socketId || ""));
  if (!entry) {
    return false;
  }

  activeDevServerSockets.delete(entry.id);
  if (entry.tunnel) {
    await entry.tunnel.close();
  }

  emitToRenderer("dev-socket-event", {
    type: "closed",
    socket: {
      id: entry.id,
      port: entry.port,
      host: entry.host,
      url: entry.url,
      provider: entry.provider,
      status: "closed",
    },
  });
  return true;
}

if (gotSingleInstanceLock) {
  app.on("second-instance", () => {
    focusMainWindow();
  });

  app.whenReady().then(() => {
    state = loadState();
    runner.codexCommand = state.codexCommand || runner.codexCommand;
    saveState();
    syncLoginItemPreference();
    startCodexMirror();
    createWindow();
  });
}

app.on("before-quit", () => {
  isQuittingApp = true;
  stopCodexMirror();
  stopDesktopStream("DeskPilot desktop is closing.").catch(() => {});
  for (const terminalId of [...activeTerminalSessions.keys()]) {
    stopTerminalSession(terminalId, "DeskPilot desktop is closing.").catch(() => {});
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (!focusMainWindow()) {
    createWindow();
  }
});

runner.on("task-event", (event) => {
  emitToRenderer("task-event", event);
  if (["thread", "status", "process.started", "process.exited"].includes(event.type)) {
    try {
      syncCodexMirror(true);
    } catch {
      // Ignore mirror refresh failures so the task stream keeps flowing.
    }
  }
  if (event.type === "status") {
    if (event.status === "completed") {
      notify("DeskPilot task completed", "A task finished successfully on this desktop.");
    } else if (event.status === "failed") {
      notify("DeskPilot task failed", event.error || "The task ended with an error.");
    } else if (event.status === "cancelled") {
      notify("DeskPilot task cancelled", "The active task was cancelled.");
    }
  }
});

ipcMain.handle("desktop:getLocalState", () => {
  return buildLocalStatePayload();
});

ipcMain.handle("desktop:chooseWorkspace", async () => {
  const result = await dialog.showOpenDialog({
    title: "Add workspace",
    properties: ["openDirectory"],
  });

  if (result.canceled || !result.filePaths.length) {
    return null;
  }

  const workspacePath = path.resolve(result.filePaths[0]);
  const existing = state.workspaces.find((workspace) => workspace.path === workspacePath);
  if (existing) {
    return existing;
  }

  const workspace = {
    id: crypto.randomUUID(),
    name: path.basename(workspacePath) || workspacePath,
    path: workspacePath,
  };
  state.workspaces = [...state.workspaces, workspace];
  saveState();
  return workspace;
});

ipcMain.handle("desktop:removeWorkspace", (_event, workspaceId) => {
  state.workspaces = state.workspaces.filter((workspace) => workspace.id !== workspaceId);
  saveState();
  return state.workspaces;
});

ipcMain.handle("desktop:updateSettings", (_event, patch) => {
  state = {
    ...state,
    ...patch,
    security: {
      ...state.security,
      ...(patch?.security || {}),
    },
  };

  if (patch?.codexCommand) {
    state.codexCommand = resolveCodexCommand(patch.codexCommand);
  }

  saveState();
  syncLoginItemPreference();
  return buildLocalStatePayload();
});

ipcMain.handle("desktop:resetDesktopIdentity", () => {
  return resetDesktopIdentity();
});

ipcMain.handle("desktop:generateQr", async (_event, value) => {
  return QRCode.toDataURL(String(value || ""));
});

ipcMain.handle("desktop:openExternal", (_event, url) => {
  if (!url) {
    return false;
  }
  shell.openExternal(String(url));
  return true;
});

ipcMain.handle("desktop:revealPath", async (_event, targetPath) => {
  const resolvedPath = resolveDesktopPath(targetPath);
  if (!resolvedPath || !fs.existsSync(resolvedPath)) {
    throw new Error(`The path does not exist: ${resolvedPath}`);
  }

  const result = await shell.openPath(resolvedPath);
  if (result) {
    throw new Error(result);
  }
  return true;
});

ipcMain.handle("desktop:focusWindow", () => {
  return focusMainWindow();
});

ipcMain.handle("desktop:createVisibleCodexThread", async () => {
  await createVisibleCodexThread();
  return true;
});

ipcMain.handle("desktop:getCodexThreadsSnapshot", (_event, options) => {
  return readCodexThreadSnapshot(options);
});

ipcMain.handle("desktop:getCodexMirrorSnapshot", (_event, options) => {
  const { snapshot } = syncCodexMirror(Boolean(options?.force));
  return snapshot;
});

ipcMain.handle("desktop:getDesktopStreamState", () => {
  return getDesktopStreamState();
});

ipcMain.handle("desktop:startDesktopStream", async (_event, options) => {
  return startDesktopStream(options);
});

ipcMain.handle("desktop:refreshDesktopStream", async () => {
  return refreshDesktopStream();
});

ipcMain.handle("desktop:stopDesktopStream", async () => {
  return stopDesktopStream("Stopped from the desktop app.");
});

ipcMain.handle("desktop:listInstalledApplications", () => {
  return listInstalledApplications();
});

ipcMain.handle("desktop:launchApplication", async (_event, target) => {
  return launchDesktopApplication(target);
});

ipcMain.handle("desktop:listDevServerSockets", () => {
  return listDevServerSockets();
});

ipcMain.handle("desktop:openDevServerSocket", async (_event, options) => {
  return openDevServerSocket(options);
});

ipcMain.handle("desktop:closeDevServerSocket", async (_event, socketId) => {
  return closeDevServerSocket(socketId);
});

ipcMain.handle("desktop:listEmulatorTargets", () => {
  return listEmulatorTargets();
});

ipcMain.handle("desktop:listActiveEmulatorSessions", () => {
  return listActiveEmulatorSessions();
});

ipcMain.handle("desktop:startEmulatorSession", async (_event, options) => {
  return startEmulatorSession(options);
});

ipcMain.handle("desktop:stopEmulatorSession", async (_event, sessionId) => {
  return stopEmulatorSession(sessionId, "Stopped from the desktop app.");
});

ipcMain.handle("desktop:sendEmulatorControl", async (_event, options) => {
  return sendEmulatorControl(options);
});

ipcMain.handle("desktop:listActiveTerminalSessions", () => {
  return listActiveTerminalSessions();
});

ipcMain.handle("desktop:startTerminalSession", async (_event, options) => {
  return startTerminalSession(options);
});

ipcMain.handle("desktop:sendTerminalInput", async (_event, options) => {
  return sendTerminalInput(options);
});

ipcMain.handle("desktop:stopTerminalSession", async (_event, terminalId, reason) => {
  return stopTerminalSession(terminalId, reason);
});

ipcMain.handle("desktop:evaluateTask", (_event, task) => {
  return assessTaskRisk(task, state.security, state.workspaces);
});

ipcMain.handle("desktop:startTask", async (_event, task) => {
  runner.startTask(task).catch((error) => {
    emitToRenderer("task-event", {
      taskId: task?.taskId || "",
      type: "status",
      status: "failed",
      error: error.message || "DeskPilot could not start this task.",
      completedAt: new Date().toISOString(),
    });
  });
  return true;
});

ipcMain.handle("desktop:cancelTask", (_event, taskId) => {
  return runner.cancelTask(taskId);
});

ipcMain.handle("desktop:resetAuthStorage", async () => {
  try {
    await session.defaultSession.clearStorageData({
      storages: ["cookies", "indexdb", "localstorage", "serviceworkers"],
    });
  } catch {
    // Fall back to direct file cleanup below.
  }
  try {
    await session.defaultSession.clearCache();
  } catch {
    // Ignore cache cleanup failures.
  }
  await clearLocalWebStorageFiles();
  return true;
});
