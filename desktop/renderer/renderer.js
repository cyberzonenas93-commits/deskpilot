import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  Timestamp,
  addDoc,
  arrayRemove,
  arrayUnion,
  writeBatch,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  DEFAULT_AGENT_RUNTIME_ID as DEFAULT_TASK_RUNTIME_ID,
  normalizeTaskExecutionRuntime,
  resolveContinuationRuntime,
  runtimeSupportsSessionResume,
  taskCanQueueReply as routedTaskCanQueueReply,
  taskCountsAsRunning as routedTaskCountsAsRunning,
  taskReplyActionLabel as routedTaskReplyActionLabel,
  taskSessionId as routedTaskSessionId,
  taskSessionRuntimeId as routedTaskSessionRuntimeId,
} from "./task_routing.mjs";

const firebaseConfig = {
  apiKey: "AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk",
  authDomain: "deskpilot-1fad9.firebaseapp.com",
  projectId: "deskpilot-1fad9",
  storageBucket: "deskpilot-1fad9.firebasestorage.app",
  messagingSenderId: "192578940522",
  appId: "1:192578940522:web:a6f0514b48384848712413",
  measurementId: "G-99MBDB8008",
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = (() => {
  try {
    return initializeAuth(firebaseApp, {
      persistence: browserLocalPersistence,
    });
  } catch {
    return getAuth(firebaseApp);
  }
})();
const db = getFirestore(firebaseApp);

function withTimeout(promise, timeoutMs, fallbackValue = null) {
  let timer = null;
  return Promise.race([
    promise.finally(() => {
      if (timer) {
        clearTimeout(timer);
      }
    }),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallbackValue), timeoutMs);
    }),
  ]);
}

const authPersistenceReady = (async () => {
  for (const persistence of [
    browserLocalPersistence,
    inMemoryPersistence,
  ]) {
    try {
      const settled = await withTimeout(setPersistence(auth, persistence), 1500, "__timeout__");
      if (settled === "__timeout__") {
        continue;
      }
      return persistence;
    } catch {
      // Try the next persistence backend.
    }
  }
  return null;
})();

const state = {
  mode: "overview",
  authMode: "sign-in",
  user: null,
  desktop: null,
  desktopDoc: null,
  desktopLiveStream: null,
  installedApplications: [],
  agentRuntimes: [],
  sockets: [],
  codexThreads: [],
  codexThreadEvents: [],
  codexProcesses: [],
  codexMirror: null,
  codexMirrorSignature: "",
  selectedCodexThreadId: "",
  syncedCodexThreadVersions: new Map(),
  emulatorTargets: [],
  emulatorSessions: [],
  pairedMobiles: [],
  pairingSessions: [],
  tasks: [],
  highlightTaskId: null,
  workspaceId: null,
  desktopPrompt: "",
  desktopPromptWorkspaceId: null,
  desktopPromptSandbox: "danger-full-access",
  desktopPromptAgentRuntimeId: "codex",
  desktopContinueSessionId: "",
  desktopContinueSessionRuntimeId: "",
  desktopContinueThreadId: "",
  desktopContinueTaskId: "",
  desktopContinuePrompt: "",
  threadReplyDraft: "",
  threadSearch: "",
  taskBuffers: new Map(),
  flushTimers: new Map(),
  processingTasks: new Set(),
  processingCommands: new Set(),
  unsubscribers: [],
  authSubmitting: false,
  authError: "",
  authEmail: "",
  authPassword: "",
  activeEditorId: "",
  interactionLockUntil: 0,
};

let emulatorSyncTimer = null;
let codexThreadSyncTimer = null;
let codexThreadEventsUnsubscribe = null;
let desktopHeartbeatTimer = null;
let collectionResubscribeTimer = null;
let pendingDeferredRender = false;

const DESKTOP_HEARTBEAT_INTERVAL_MS = 10000;
const COLLECTION_RESUBSCRIBE_DELAY_MS = 2500;

const $app = document.getElementById("app");

function nowIso() {
  return new Date().toISOString();
}

function shortId(value) {
  return String(value || "").slice(0, 8);
}

function getCompatibleAiApplications() {
  return [...(state.installedApplications || [])]
    .filter((application) => application.integrationId)
    .sort((a, b) => {
      const rankDelta = Number(a.compatibilityRank || 999) - Number(b.compatibilityRank || 999);
      if (rankDelta !== 0) {
        return rankDelta;
      }
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
}

function getPreferredAiApplication() {
  const preferredId = String(state.desktop?.preferredAiApplicationId || "").trim();
  const compatibleApplications = getCompatibleAiApplications();
  if (!preferredId) {
    return null;
  }

  return (
    compatibleApplications.find(
      (application) =>
        application.integrationId === preferredId || application.id === preferredId,
    ) || null
  );
}

function getPreferredAgentRuntimeId() {
  return normalizeAgentRuntimeId(
    state.desktop?.preferredAgentRuntimeId || state.desktopPromptAgentRuntimeId,
  );
}

function getTaskExecutionRuntimes() {
  return [...(state.agentRuntimes || [])]
    .filter((runtime) => runtime.supportsTaskExecution === true)
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

function formatCompatibleAppLabel(application) {
  return application?.integrationDisplayName || application?.name || "Compatible editor";
}

function compatibleApplicationNeedle(application) {
  const aliases = [
    application?.integrationDisplayName,
    application?.name,
    ...(Array.isArray(application?.promptAliases) ? application.promptAliases : []),
  ]
    .map((entry) => String(entry || "").trim().toLowerCase())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  return aliases[0] || "";
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function captureFocusedInputState() {
  const active = document.activeElement;
  if (
    !active ||
    !(
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement
    )
  ) {
    return null;
  }

  if (!active.id) {
    return null;
  }

  return {
    id: active.id,
    value: "value" in active ? active.value : "",
    checked:
      active instanceof HTMLInputElement &&
      ["checkbox", "radio"].includes(active.type)
        ? active.checked
        : null,
    selectionStart:
      typeof active.selectionStart === "number" ? active.selectionStart : null,
    selectionEnd:
      typeof active.selectionEnd === "number" ? active.selectionEnd : null,
    scrollTop: typeof active.scrollTop === "number" ? active.scrollTop : 0,
  };
}

function shouldDeferRenderWhileEditing(snapshot) {
  if (!snapshot?.id) {
    return false;
  }

  return [
    "desktopPromptInput",
    "threadReplyInput",
    "authEmail",
    "authPassword",
    "threadSearchInput",
    "desktopPromptWorkspace",
    "desktopPromptSandbox",
    "desktopPromptRuntime",
    "fileAccessMode",
    "dangerousActionMode",
    "desktopNotifications",
    "openAtLogin",
    "preferredAiApplication",
  ].includes(snapshot.id);
}

function isEditorActive(editorId = "") {
  return state.activeEditorId === editorId;
}

function isAnyTextEditorActive() {
  return Boolean(state.activeEditorId);
}

function beginInteractionLock(durationMs = 1500) {
  state.interactionLockUntil = Date.now() + durationMs;
}

function isInteractionLocked() {
  return Date.now() < (state.interactionLockUntil || 0);
}

function applyFocusedInputState(snapshot) {
  if (!snapshot?.id) {
    return;
  }

  switch (snapshot.id) {
    case "authEmail":
      state.authEmail = snapshot.value || "";
      break;
    case "authPassword":
      state.authPassword = snapshot.value || "";
      break;
    case "desktopPromptInput":
      state.desktopPrompt = snapshot.value || "";
      break;
    case "threadReplyInput":
      state.threadReplyDraft = snapshot.value || "";
      break;
    case "threadSearchInput":
      state.threadSearch = snapshot.value || "";
      break;
    case "desktopPromptWorkspace":
      state.desktopPromptWorkspaceId = snapshot.value || "";
      break;
    case "desktopPromptSandbox":
      state.desktopPromptSandbox = snapshot.value || "workspace-write";
      break;
    case "desktopPromptRuntime":
      state.desktopPromptAgentRuntimeId = snapshot.value || DEFAULT_TASK_RUNTIME_ID;
      state.desktop = {
        ...(state.desktop || {}),
        preferredAgentRuntimeId: snapshot.value || DEFAULT_TASK_RUNTIME_ID,
      };
      break;
    case "fileAccessMode":
      state.desktop = {
        ...(state.desktop || {}),
        security: {
          ...((state.desktop || {}).security || {}),
          fileAccessMode: snapshot.value || "prompt",
        },
      };
      break;
    case "dangerousActionMode":
      state.desktop = {
        ...(state.desktop || {}),
        security: {
          ...((state.desktop || {}).security || {}),
          dangerousActionMode: snapshot.value || "prompt",
        },
      };
      break;
    case "desktopNotifications":
      state.desktop = {
        ...(state.desktop || {}),
        desktopNotifications: Boolean(snapshot.checked),
      };
      break;
    case "openAtLogin":
      state.desktop = {
        ...(state.desktop || {}),
        openAtLogin: Boolean(snapshot.checked),
      };
      break;
    case "preferredAiApplication":
      state.desktop = {
        ...(state.desktop || {}),
        preferredAiApplicationId: snapshot.value || "",
      };
      break;
    default:
      break;
  }
}

function restoreFocusedInputState(snapshot) {
  if (!snapshot?.id) {
    return false;
  }

  const field = document.getElementById(snapshot.id);
  if (
    !field ||
    !(
      field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement ||
      field instanceof HTMLSelectElement
    )
  ) {
    return false;
  }

  if ("value" in field && typeof snapshot.value === "string" && field.value !== snapshot.value) {
    field.value = snapshot.value;
  }

  if (
    field instanceof HTMLInputElement &&
    ["checkbox", "radio"].includes(field.type) &&
    typeof snapshot.checked === "boolean" &&
    field.checked !== snapshot.checked
  ) {
    field.checked = snapshot.checked;
  }

  try {
    field.focus({ preventScroll: true });
  } catch {
    field.focus();
  }

  if (
    typeof snapshot.selectionStart === "number" &&
    typeof snapshot.selectionEnd === "number" &&
    typeof field.setSelectionRange === "function"
  ) {
    try {
      field.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd);
    } catch {
      // Some field types do not support selection ranges.
    }
  }

  if (typeof snapshot.scrollTop === "number" && "scrollTop" in field) {
    field.scrollTop = snapshot.scrollTop;
  }

  return true;
}

function flushDeferredRenderSoon() {
  if (!pendingDeferredRender) {
    return;
  }

  setTimeout(() => {
    if (!pendingDeferredRender) {
      return;
    }

    render({ force: true });
  }, 0);
}

function toDateValue(value) {
  if (!value) {
    return null;
  }
  if (typeof value === "object" && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateTime(value) {
  const date = toDateValue(value);
  return date ? date.toLocaleString() : "";
}

function formatRelativeTime(value) {
  const date = toDateValue(value);
  if (!date) {
    return "";
  }

  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.round(diffMs / 60000);
  if (Math.abs(diffMinutes) < 1) {
    return "just now";
  }
  if (Math.abs(diffMinutes) < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.round(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}d ago`;
}

function eventToneClass(event) {
  const type = String(event.type || "");
  const role = String(event.role || "");
  if (role === "user") {
    return "thread-event-user";
  }
  if (role === "assistant") {
    return type === "assistant_commentary" ? "thread-event-commentary" : "thread-event-assistant";
  }
  if (type === "tool_call" || type === "tool_output" || role === "tool") {
    return "thread-event-tool";
  }
  return "thread-event-system";
}

function eventDisplayLabel(event) {
  const type = String(event.type || "");
  if (type === "assistant_commentary") {
    return "Commentary";
  }
  if (type === "assistant_message") {
    return "Assistant";
  }
  if (type === "user_message") {
    return "You";
  }
  if (type === "tool_call") {
    return "Tool call";
  }
  if (type === "tool_output") {
    return "Tool output";
  }
  if (event.role) {
    return String(event.role);
  }
  return type || "Event";
}

function socketLabel(socket) {
  return `${socket.port}${socket.host ? ` on ${socket.host}` : ""}`;
}

function threadReplyTargetText(thread) {
  if (!thread) {
    return "";
  }
  return (
    String(thread.lastUserMessage || "").trim() ||
    String(thread.lastAssistantMessage || "").trim() ||
    String(thread.title || "").trim() ||
    String(thread.id || "").trim()
  );
}

function taskSessionId(task) {
  return routedTaskSessionId(task);
}

function taskSessionRuntimeId(task) {
  return routedTaskSessionRuntimeId(task);
}

function supportsSessionResume(runtimeId) {
  return runtimeSupportsSessionResume(runtimeId, state.agentRuntimes || []);
}

function shouldForkFullAccessThread(sandboxMode, resumeThreadId, runtimeId = "codex") {
  return (
    normalizeAgentRuntimeId(runtimeId) === DEFAULT_TASK_RUNTIME_ID &&
    String(sandboxMode || "").trim() === "danger-full-access" &&
    String(resumeThreadId || "").trim().length > 0
  );
}

function normalizeAgentRuntimeId(value, fallback = DEFAULT_TASK_RUNTIME_ID) {
  return String(value || fallback).trim() || fallback;
}

function threadContinuationContext(thread, replyTarget = "") {
  if (!thread) {
    return "";
  }

  const recentEvents = Array.isArray(thread.events) ? thread.events.slice(-6) : [];
  const conversation = recentEvents
    .map((event) => {
      const role = String(event.role || "").trim();
      const text = String(event.text || "").trim();
      if (!text) {
        return "";
      }
      if (role === "user") {
        return `User: ${text}`;
      }
      if (role === "assistant") {
        return `Assistant: ${text}`;
      }
      return `System: ${text}`;
    })
    .filter(Boolean)
    .join("\n\n");

  const fallbackConversation = [
    String(thread.lastUserMessage || "").trim()
      ? `User: ${String(thread.lastUserMessage || "").trim()}`
      : "",
    String(thread.lastAssistantMessage || "").trim()
      ? `Assistant: ${String(thread.lastAssistantMessage || "").trim()}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const contextBody = conversation || fallbackConversation;
  if (!contextBody) {
    return "";
  }

  const explicitReplyTarget = String(replyTarget || "").trim();
  const threadTitle = String(thread.title || "").trim();
  const header = explicitReplyTarget || threadTitle || "Earlier Codex conversation";
  return [
    "Continue this DeskPilot/Codex conversation in a fresh full-access run.",
    `Previous conversation anchor: ${header}`,
    "",
    contextBody,
    "",
    "Respond as the assistant continuing the same work.",
    "",
  ].join("\n");
}

function taskStatusPill(status) {
  const tone = status === "completed" ? "success" : status === "failed" ? "danger" : "";
  return `<span class="pill ${tone}">${status.replaceAll("_", " ")}</span>`;
}

function taskCountsAsRunning(task) {
  return routedTaskCountsAsRunning(task);
}

function taskCanQueueReply(task) {
  return routedTaskCanQueueReply(task, state.agentRuntimes || []);
}

function taskReplyActionLabel(task) {
  return routedTaskReplyActionLabel(task, state.agentRuntimes || []);
}

function renderTaskList(tasks, emptyMessage) {
  if (!tasks.length) {
    return `<div class="empty">${emptyMessage}</div>`;
  }

  return tasks
    .map((task) => {
      const logs = (task.logs || []).slice(-20).join("\n");
      const isHighlighted = task.id === state.highlightTaskId;
      const canCancel = taskCountsAsRunning(task);
      const canReply = taskCanQueueReply(task);
      const sessionId = taskSessionId(task);
      const sessionRuntimeId = taskSessionRuntimeId(task);
      const statusNotes = [
        task.replyToPrompt
          ? `<p style="margin-top: 8px;"><strong>Replying to:</strong> ${task.replyToPrompt}</p>`
          : "",
        task.queueReason
          ? `<p style="margin-top: 8px; color: #ffe3a6;"><strong>Queue:</strong> ${task.queueReason}</p>`
          : "",
        task.waitingOnTaskId
          ? `<p style="margin-top: 8px;"><strong>Waiting on task:</strong> ${shortId(task.waitingOnTaskId)}</p>`
          : "",
        sessionId
          ? `<p style="margin-top: 8px;"><strong>${escapeHtml(
              sessionRuntimeId === DEFAULT_TASK_RUNTIME_ID ? "Session" : `${sessionRuntimeId} session`,
            )}:</strong> ${escapeHtml(sessionId)}</p>`
          : "",
        task.finalMessage
          ? `<p style="margin-top: 8px;"><strong>Final:</strong> ${task.finalMessage}</p>`
          : "",
        task.error
          ? `<p style="margin-top: 8px; color: #ffd6df;"><strong>Error:</strong> ${task.error}</p>`
          : "",
      ]
        .filter(Boolean)
        .join("");

      return `
        <div class="list-item" style="${isHighlighted ? "border: 1px solid rgba(74, 215, 255, 0.8); box-shadow: 0 0 0 1px rgba(74, 215, 255, 0.18);" : ""}">
          <div class="row" style="justify-content: space-between; align-items: flex-start;">
            <div style="flex: 1;">
              <div class="row wrap" style="margin-bottom: 10px;">
                ${taskStatusPill(task.status)}
                <span class="pill">${task.sandboxMode}</span>
                ${task.agentRuntimeId ? `<span class="pill">${task.agentRuntimeId}</span>` : ""}
                <span class="pill">${shortId(task.id)}</span>
                ${sessionId ? `<span class="pill">${escapeHtml(shortId(sessionId))}</span>` : ""}
              </div>
              <h4>${task.prompt}</h4>
              <p>${task.workspacePath || task.workspaceName || "Unknown workspace"}</p>
              ${statusNotes}
              ${logs ? `<div class="task-log">${logs}</div>` : ""}
            </div>
            <div class="row wrap">
              ${task.status === "waiting_approval" ? `<button class="button" data-approve="${task.id}">Approve</button>` : ""}
              ${task.status === "waiting_approval" ? `<button class="button-secondary" data-deny="${task.id}">Reject</button>` : ""}
              ${canReply ? `<button class="button-secondary" data-continue-task="${task.id}">${taskReplyActionLabel(task)}</button>` : ""}
              ${canCancel ? `<button class="button-danger" data-cancel="${task.id}">Cancel</button>` : ""}
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderTaskListSection({ title, caption, tasks, emptyMessage }) {
  return `
    <section class="card">
      <h2 class="section-title">${title}</h2>
      <p class="section-caption">${caption}</p>
      <div class="list">${renderTaskList(tasks, emptyMessage)}</div>
    </section>
  `;
}

function renderSetupChecklist() {
  const desktop = state.desktop || {};
  const workspaces = desktop.workspaces || [];
  const taskRunner = desktop.taskRunner || {};
  const pairedMobiles = state.pairedMobiles || [];
  const security = desktop.security || {};
  const compatibleApplications = getCompatibleAiApplications();
  const checklist = [
    {
      done: Boolean(state.user?.email),
      title: "Desktop account signed in",
      detail: state.user?.email
        ? `Connected as ${state.user.email}.`
        : "Sign in with your DeskPilot account on this computer.",
      actionLabel: "",
      actionNav: "",
    },
    {
      done: Boolean(taskRunner.hasCodexBinary),
      title: "Codex command available",
      detail: taskRunner.hasCodexBinary
        ? `${taskRunner.codexCommand || "codex"} is ready to run tasks.`
        : "Install Codex on this computer and make sure the command is available in PATH.",
      actionLabel: "",
      actionNav: "",
    },
    {
      done: compatibleApplications.length > 0,
      title: "AI editor compatibility detected",
      detail: compatibleApplications.length
        ? `${compatibleApplications.length} compatible editor${
            compatibleApplications.length === 1 ? "" : "s"
          } found: ${compatibleApplications
            .slice(0, 3)
            .map((application) => formatCompatibleAppLabel(application))
            .join(", ")}${compatibleApplications.length > 3 ? ", and more." : "."}`
        : "Install Cursor, VS Code, Windsurf, Zed, or another supported editor to open workspaces straight from DeskPilot.",
      actionLabel: "Review compatibility",
      actionNav: "workspaces",
    },
    {
      done: workspaces.length > 0,
      title: "At least one workspace saved",
      detail: workspaces.length
        ? `${workspaces.length} workspace${workspaces.length === 1 ? "" : "s"} saved for quick access.`
        : "Add the folders you want DeskPilot to work inside.",
      actionLabel: "Manage workspaces",
      actionNav: "workspaces",
    },
    {
      done: pairedMobiles.length > 0,
      title: "Phone connected",
      detail: pairedMobiles.length
        ? `${pairedMobiles.length} signed-in phone${pairedMobiles.length === 1 ? "" : "s"} can control this desktop.`
        : "Install DeskPilot on a phone and sign in with this same account to connect automatically.",
      actionLabel: "Open pairing",
      actionNav: "pairing",
    },
    {
      done:
        ["prompt", "full", "workspaces"].includes(security.fileAccessMode) &&
        ["prompt", "allow"].includes(security.dangerousActionMode),
      title: "Security defaults reviewed",
      detail:
        security.fileAccessMode === "full"
          ? "Full file access is enabled."
          : security.fileAccessMode === "workspaces"
            ? "Tasks are locked to saved workspaces."
            : "Tasks prompt when they leave saved workspaces.",
      actionLabel: "Review security",
      actionNav: "workspaces",
    },
    {
      done: desktop.openAtLogin !== false,
      title: "Desktop starts with this computer",
      detail:
        desktop.openAtLogin !== false
          ? "DeskPilot is set to start when this computer logs in."
          : "Turn on auto-start so the desktop is available without manual launch.",
      actionLabel: desktop.openAtLogin !== false ? "" : "Review settings",
      actionNav: desktop.openAtLogin !== false ? "" : "workspaces",
    },
  ];

  const completed = checklist.filter((item) => item.done).length;

  return `
    <section class="card checklist-card">
      <div class="row" style="justify-content: space-between; align-items: flex-start;">
        <div>
          <h2 class="section-title">Setup checklist</h2>
          <p class="section-caption">
            This is the quickest way to get a new computer ready for DeskPilot without any machine-specific tweaks.
          </p>
        </div>
        <span class="pill ${completed === checklist.length ? "success" : ""}">${completed}/${checklist.length} ready</span>
      </div>
      <div class="setup-checklist">
        ${checklist
          .map(
            (item) => `
              <div class="setup-item ${item.done ? "done" : ""}">
                <div class="setup-item-main">
                  <div class="setup-item-icon">${item.done ? "✓" : "•"}</div>
                  <div>
                    <h4>${item.title}</h4>
                    <p>${item.detail}</p>
                  </div>
                </div>
                ${
                  item.actionLabel && item.actionNav
                    ? `<button class="button-secondary" data-nav="${item.actionNav}">${item.actionLabel}</button>`
                    : ""
                }
              </div>
            `,
          )
          .join("")}
      </div>
    </section>
  `;
}

function render(options = {}) {
  const focusedInput = captureFocusedInputState();
  if (
    !options.force &&
    (shouldDeferRenderWhileEditing(focusedInput) || isInteractionLocked())
  ) {
    applyFocusedInputState(focusedInput);
    pendingDeferredRender = true;
    return;
  }

  pendingDeferredRender = false;
  applyFocusedInputState(focusedInput);

  if (!state.user) {
    renderAuth(focusedInput);
    return;
  }

  const desktop = state.desktop || {};
  const desktopDoc = state.desktopDoc || {};
  const pairedMobiles = state.pairedMobiles || [];
  const pendingApprovals = state.tasks.filter((task) => task.status === "waiting_approval");
  const activeTasks = state.tasks.filter((task) => taskCountsAsRunning(task));
  const latestTask = state.tasks[0] || null;
  const activeSockets = state.sockets.filter((socket) => socket.status === "active");
  const activeEmulators = state.emulatorSessions.filter((session) => session.status === "active");

  const renderNavButtons = (items) =>
    items
      .map(
        ([id, label]) =>
          `<button class="nav-button ${state.mode === id ? "active" : ""}" data-nav="${id}">${label}</button>`,
      )
      .join("");

  const primaryNav = renderNavButtons([
    ["overview", "New prompt"],
    ["threads", `Chats${state.codexThreads.length ? ` (${state.codexThreads.length})` : ""}`],
    ["running", `Running${activeTasks.length ? ` (${activeTasks.length})` : ""}`],
    ["emulators", `Live${activeEmulators.length ? ` (${activeEmulators.length})` : ""}`],
  ]);
  const manageNav = renderNavButtons([
    ["tasks", "History"],
    ["approvals", `Approvals${pendingApprovals.length ? ` (${pendingApprovals.length})` : ""}`],
    ["workspaces", "Tools"],
    ["pairing", "Devices"],
  ]);

  const desktopStatus =
    desktopDoc.status === "online" ? '<span class="pill success">Online</span>' : '<span class="pill">Offline</span>';
  const desktopSummary = `
    <div class="workspace-summary">
      <div class="summary-pill">
        <span class="summary-label">Phones</span>
        <strong>${pairedMobiles.length}</strong>
      </div>
      <div class="summary-pill">
        <span class="summary-label">Running</span>
        <strong>${activeTasks.length}</strong>
      </div>
      <div class="summary-pill">
        <span class="summary-label">Approvals</span>
        <strong>${pendingApprovals.length}</strong>
      </div>
      <div class="summary-pill">
        <span class="summary-label">Sockets</span>
        <strong>${activeSockets.length}</strong>
      </div>
      <div class="summary-pill">
        <span class="summary-label">Emulators</span>
        <strong>${activeEmulators.length}</strong>
      </div>
    </div>
  `;

  $app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="sidebar-top">
          <div class="brand">
            <div class="brand-title">DeskPilot</div>
            <div class="brand-subtitle">Codex-style control surface for your desktop</div>
          </div>
          <button class="compose-launch ${state.mode === "overview" ? "active" : ""}" data-nav="overview">
            <span>+</span>
            <span>New prompt</span>
          </button>
          <div class="sidebar-section">
            <div class="sidebar-section-label">Workspace</div>
            <div class="nav-group">${primaryNav}</div>
          </div>
          <div class="sidebar-section">
            <div class="sidebar-section-label">Manage</div>
            <div class="nav-group">${manageNav}</div>
          </div>
        </div>
        <div class="sidebar-footer">
          <div class="sidebar-account">
            <div class="sidebar-account-title">${desktop.deviceName || "DeskPilot desktop"}</div>
            <div class="sidebar-account-copy">${state.user.email || ""}</div>
          </div>
          <div class="row wrap">
            <button class="button-secondary" id="openHostingButton">Open site</button>
            <button class="button-secondary" id="signOutButton">Sign out</button>
          </div>
        </div>
      </aside>
      <main class="workspace">
        <header class="workspace-header">
          <div class="workspace-header-main">
            <div class="workspace-kicker">${state.mode === "overview" ? "Compose" : state.mode}</div>
            <h1>${desktop.deviceName || "DeskPilot desktop"}</h1>
            <p>
              Signed in as <strong>${state.user.email}</strong>. This desktop stays connected to Firebase, mirrors its Codex threads, and can keep processing prompts from your phone.
            </p>
          </div>
          <div class="workspace-header-side">
            ${desktopStatus}
            ${latestTask ? `<span class="pill">${escapeHtml(latestTask.status || "queued")}</span>` : ""}
          </div>
        </header>
        ${desktopSummary}
        <section class="workspace-stage">
          ${renderCurrentSection()}
        </section>
      </main>
    </div>
  `;

  bindCommonEvents();
  restoreFocusedInputState(focusedInput);
}

function renderCurrentSection() {
  switch (state.mode) {
    case "running":
      return renderRunningSection();
    case "threads":
      return renderThreadsSection();
    case "pairing":
      return renderPairingSection();
    case "emulators":
      return renderEmulatorsSection();
    case "workspaces":
      return renderWorkspaceSection();
    case "approvals":
      return renderApprovalsSection();
    case "tasks":
      return renderTasksSection();
    default:
      return renderOverviewSection();
  }
}

function renderOverviewSection() {
  const desktop = state.desktop || {};
  const desktopDoc = state.desktopDoc || {};
  const taskRunner = desktop.taskRunner || {};
  const latestTask = state.tasks[0];
  const activeTaskCount = state.tasks.filter((task) => task.status === "running").length;
  const activeSockets = state.sockets.filter((socket) => socket.status === "active");
  const workspaces = desktop.workspaces || [];
  const compatibleApplications = getCompatibleAiApplications();
  const taskExecutionRuntimes = getTaskExecutionRuntimes();
  const preferredApplication = getPreferredAiApplication();
  const selectedWorkspaceId =
    state.desktopPromptWorkspaceId || workspaces[0]?.id || "";
  const runtimeChoices =
    taskExecutionRuntimes.length > 0
      ? taskExecutionRuntimes
      : [{ id: "codex", name: "Codex CLI", provider: "OpenAI" }];
  const lockedContinuationRuntimeId = normalizeAgentRuntimeId(
    state.desktopContinueSessionRuntimeId ||
      (state.desktopContinueThreadId ? DEFAULT_TASK_RUNTIME_ID : ""),
    "",
  );
  const runtimeLockedByContinuation = Boolean(
    lockedContinuationRuntimeId &&
      (state.desktopContinueSessionId || state.desktopContinueTaskId),
  );
  const selectedRuntimeId = runtimeLockedByContinuation
    ? lockedContinuationRuntimeId
    : normalizeTaskExecutionRuntime({
        requestedAgentRuntimeId: state.desktopPromptAgentRuntimeId,
        preferredAgentRuntimeId: getPreferredAgentRuntimeId(),
        runtimes: taskExecutionRuntimes,
        defaultAgentRuntimeId:
          taskRunner.defaultAgentRuntimeId || DEFAULT_TASK_RUNTIME_ID,
      });
  const selectedRuntime =
    runtimeChoices.find(
      (runtime) => normalizeAgentRuntimeId(runtime.id) === selectedRuntimeId,
    ) || runtimeChoices[0];
  const selectedRuntimeDetected = taskExecutionRuntimes.some(
    (runtime) => normalizeAgentRuntimeId(runtime.id) === selectedRuntimeId,
  );
  const activeEmulators = state.emulatorSessions.filter((session) => session.status === "active");
  const socketSummary = activeSockets.length
    ? activeSockets
        .map((socket) => `${socketLabel(socket)} → <a href="${socket.url}" target="_blank" rel="noreferrer">${socket.url}</a>`)
        .join("<br />")
    : "No dev server sockets are open right now.";

  return `
    <div class="workspace-grid">
      <section class="card chat-workbench-main">
        <div class="chat-workbench-header">
          <div>
            <div class="section-kicker">New prompt</div>
            <h2 class="section-title">Start a run with your preferred agent</h2>
            <p class="section-caption">
              Compose once, keep the session alive when the runtime supports it, and let the phone and desktop follow the same work.
            </p>
          </div>
          <div class="row wrap">
            ${latestTask ? `<span class="pill">${escapeHtml(latestTask.status || "queued")}</span>` : ""}
            ${
              selectedRuntimeDetected
                ? `<span class="pill success">${escapeHtml(
                    selectedRuntime.name || selectedRuntime.id || "Runtime",
                  )} ready</span>`
                : '<span class="pill danger">No runtime detected</span>'
            }
          </div>
        </div>
        <div class="stack">
          <div class="field">
            <label for="desktopPromptInput">Prompt</label>
            <textarea id="desktopPromptInput" rows="7" placeholder="Open the repo, inspect the latest changes, and summarize what needs attention." spellcheck="false">${state.desktopPrompt || ""}</textarea>
          </div>
          <div class="row wrap">
            <div class="field">
              <label for="desktopPromptWorkspace">Workspace</label>
              <select id="desktopPromptWorkspace">
                ${workspaces
                  .map(
                    (workspace) => `
                      <option value="${workspace.id}" ${workspace.id === selectedWorkspaceId ? "selected" : ""}>
                        ${workspace.name}
                      </option>
                    `,
                  )
                  .join("")}
              </select>
            </div>
            <div class="field">
              <label for="desktopPromptSandbox">Sandbox</label>
              <select id="desktopPromptSandbox">
                <option value="read-only" ${state.desktopPromptSandbox === "read-only" ? "selected" : ""}>Read only</option>
                <option value="workspace-write" ${state.desktopPromptSandbox === "workspace-write" ? "selected" : ""}>Workspace write</option>
                <option value="danger-full-access" ${state.desktopPromptSandbox === "danger-full-access" ? "selected" : ""}>Danger full access</option>
              </select>
            </div>
            <div class="field">
              <label for="desktopPromptRuntime">Runtime</label>
              <select id="desktopPromptRuntime" ${runtimeLockedByContinuation ? "disabled" : ""}>
                ${runtimeChoices
                  .map(
                    (runtime) => `
                      <option value="${escapeHtml(runtime.id || "codex")}" ${
                        String(runtime.id || "codex") === String(selectedRuntimeId) ? "selected" : ""
                      }>
                        ${escapeHtml(runtime.name || runtime.id || "Codex CLI")}
                      </option>
                    `,
                  )
                  .join("")}
              </select>
            </div>
          </div>
          ${
            state.desktopContinueSessionId || state.desktopContinueTaskId
              ? `
                <div class="thread-quote-card">
                  <h4>${
                    state.desktopContinueSessionId
                      ? `Replying to ${escapeHtml(
                          normalizeAgentRuntimeId(
                            state.desktopContinueSessionRuntimeId || DEFAULT_TASK_RUNTIME_ID,
                          ),
                        )} session ${shortId(
                          state.desktopContinueSessionId,
                        )}`
                      : `Queueing behind task ${shortId(state.desktopContinueTaskId)}`
                  }</h4>
                  <p>${state.desktopContinuePrompt || state.desktopContinueSessionId || state.desktopContinueTaskId}</p>
                  <div class="row wrap" style="margin-top: 10px;">
                    <button class="button-secondary" id="clearDesktopContinueButton">Clear reply</button>
                  </div>
                </div>
              `
              : ""
          }
          <div class="row wrap">
            <button class="button" id="desktopPromptSendButton">Send prompt</button>
            <button class="button-secondary" id="desktopPromptClearButton">Clear</button>
          </div>
        </div>
      </section>
      <div class="stack">
        <section class="card">
          <div class="row" style="justify-content: space-between; align-items: flex-start;">
            <div>
              <div class="section-kicker">Status</div>
              <h2 class="section-title">Current activity</h2>
              <p class="section-caption">The same live state is mirrored straight to the phone app.</p>
            </div>
            ${desktopDoc.status === "online" ? '<span class="pill success">Live sync</span>' : '<span class="pill">Offline</span>'}
          </div>
          <div class="stack">
            <div class="list-item compact">
            <h4>Active tasks</h4>
            <p>${
              activeTaskCount > 0
                ? `${activeTaskCount} task${activeTaskCount === 1 ? "" : "s"} running now.`
                : "No active tasks right now."
            }</p>
          </div>
          <div class="list-item compact">
            <h4>Paired mobile installs</h4>
            <p>${state.pairedMobiles.length ? state.pairedMobiles.map((device) => device.name).join(", ") : "No mobile devices paired yet."}</p>
          </div>
          <div class="list-item compact">
            <h4>Latest result</h4>
            <p>${latestTask ? `${latestTask.status} for ${latestTask.prompt}` : "No tasks have run yet on this desktop."}</p>
          </div>
          <div class="list-item compact">
            <h4>Dev server sockets</h4>
            <p>${socketSummary}</p>
          </div>
          <div class="list-item compact">
            <h4>Emulator mode</h4>
            <p>${activeEmulators.length ? `${activeEmulators.length} emulator session${activeEmulators.length === 1 ? "" : "s"} currently streaming to the phone.` : "No emulator sessions are active right now."}</p>
          </div>
          <div class="list-item compact">
            <h4>Codex command</h4>
            <p>${taskRunner.codexCommand || "codex"}${taskRunner.hasCodexBinary ? "" : " (not found yet)"}</p>
          </div>
          <div class="list-item compact">
            <h4>Compatible AI editors</h4>
            <p>${
              compatibleApplications.length
                ? compatibleApplications
                    .slice(0, 4)
                    .map((application) => formatCompatibleAppLabel(application))
                    .join(", ")
                : "No supported AI editors have been detected on this desktop yet."
            }</p>
          </div>
          <div class="list-item compact">
            <h4>Preferred editor</h4>
            <p>${
              preferredApplication
                ? `${formatCompatibleAppLabel(preferredApplication)}${
                    preferredApplication.aiMode ? ` • ${preferredApplication.aiMode}` : ""
                  }`
                : "Pick a preferred editor in Workspaces to open projects faster."
            }</p>
          </div>
          <div class="list-item compact">
            <h4>Agent runtimes</h4>
            <p>${
              state.agentRuntimes.length
                ? state.agentRuntimes
                    .map(
                      (runtime) =>
                        `${runtime.name} (${runtime.command})${
                          runtime.supportsTaskExecution ? " • runnable" : ""
                        }`,
                    )
                    .join(", ")
                : "Only Codex task execution is configured right now."
            }</p>
          </div>
          </div>
        </section>
        ${renderSetupChecklist()}
      </div>
      ${state.tasks.length
        ? `
          <section class="card workspace-wide">
            <div class="row" style="justify-content: space-between; align-items: flex-start;">
              <div>
                <div class="section-kicker">History</div>
                <h2 class="section-title">Recent runs</h2>
                <p class="section-caption">
                  This feed mirrors the same prompts, replies, and results your phone sees.
                </p>
              </div>
            </div>
            <div class="list compact-list">
              ${renderTaskList(state.tasks.slice(0, 6), "No tasks have run yet.")}
            </div>
          </section>
        `
        : ""}
    </div>
  `;
}

function renderPairingSection() {
  const activeSession = state.pairingSessions[0];
  const pairedList = state.pairedMobiles.length
    ? state.pairedMobiles
        .map(
          (device) => `
            <div class="list-item">
              <div class="row" style="justify-content: space-between;">
                <div>
                  <h4>${device.name}</h4>
                  <p>${device.platform} • ${device.lastSeenAt || "Never seen"}</p>
                </div>
              </div>
            </div>
          `,
        )
        .join("")
    : '<div class="empty">No signed-in phones are visible yet. Open DeskPilot on your phone with this same account and it will appear automatically.</div>';

  return `
    <div class="grid">
      <section class="card half">
        <h2 class="section-title">Automatic connections</h2>
        <p class="section-caption">
          Phones and desktops signed into the same DeskPilot account connect automatically. QR pairing is only here as a fallback if you want to link a device manually.
        </p>
        ${
          activeSession
            ? `
              <div class="qr-wrap">
                <img class="qr-box" src="${activeSession.qrDataUrl}" alt="Pairing QR code" />
                <div class="stack">
                  <div class="list-item">
                    <h4>Pairing URL</h4>
                    <p>${activeSession.url}</p>
                  </div>
                  <div class="list-item">
                    <h4>Expires</h4>
                    <p>${activeSession.expiresAt}</p>
                  </div>
                  <div class="row wrap">
                    <button class="button" id="refreshPairingButton">Create fallback QR</button>
                    <button class="button-secondary" id="copyPairingButton">Copy link</button>
                  </div>
                </div>
              </div>
            `
            : `
              <div class="empty">Automatic same-account pairing is active. If you still want a manual link, generate a fallback QR session.</div>
              <div style="margin-top: 16px;">
                <button class="button" id="refreshPairingButton">Generate fallback QR</button>
              </div>
            `
        }
      </section>
      <section class="card half">
        <h2 class="section-title">Signed-in phones</h2>
        <p class="section-caption">Any phone signed into this same account can send prompts, monitor tasks, and receive completion notifications for this desktop.</p>
        <div class="list">${pairedList}</div>
      </section>
    </div>
  `;
}

function renderThreadsSection() {
  const allThreads = (state.codexThreads || []).filter((thread) => !isArchivedThread(thread));
  const mirrorStatus = state.codexMirror?.connected
    ? `Live mirror active • ${state.codexMirror.threadCount || allThreads.length} thread${
        Number(state.codexMirror.threadCount || allThreads.length) === 1 ? "" : "s"
      } • ${state.codexMirror.processCount || 0} process${
        Number(state.codexMirror.processCount || 0) === 1 ? "" : "es"
      }`
    : "DeskPilot is reconnecting to the local Codex mirror.";
  const search = String(state.threadSearch || "").trim().toLowerCase();
  const threads = search
    ? allThreads.filter((thread) => {
        const haystack = [
          thread.title,
          thread.lastUserMessage,
          thread.lastAssistantMessage,
          thread.cwd,
        ]
          .filter(Boolean)
          .join("\n")
          .toLowerCase();
        return haystack.includes(search);
      })
    : allThreads;
  const selectedThread =
    threads.find((thread) => thread.id === state.selectedCodexThreadId) ||
    (!search ? allThreads.find((thread) => thread.id === state.selectedCodexThreadId) : null) ||
    threads[0] ||
    (!search ? allThreads[0] : null);
  const events = state.codexThreadEvents || [];
  const replyTarget = threadReplyTargetText(selectedThread);

  const detail = selectedThread
    ? `
      <div class="thread-detail">
        <div class="thread-detail-header">
          <div class="thread-detail-meta">
            <div class="row wrap" style="margin-bottom: 10px;">
              <span class="pill">${escapeHtml(selectedThread.source || "codex")}</span>
              ${selectedThread.modelProvider ? `<span class="pill">${escapeHtml(selectedThread.modelProvider)}</span>` : ""}
              ${selectedThread.desktopDeviceId === state.desktop?.deviceId ? `<span class="pill success">This desktop</span>` : ""}
              ${selectedThread.updatedAt ? `<span class="pill">${escapeHtml(formatRelativeTime(selectedThread.updatedAt))}</span>` : ""}
            </div>
            <h2 class="thread-title">${escapeHtml(selectedThread.title)}</h2>
            <div class="thread-subtitle">
              ${selectedThread.cwd ? `<span>${escapeHtml(selectedThread.cwd)}</span>` : "<span>No workspace path recorded.</span>"}
              ${selectedThread.updatedAt ? `<span>${escapeHtml(formatDateTime(selectedThread.updatedAt))}</span>` : ""}
            </div>
          </div>
          <div class="row wrap">
            <button class="button-secondary" data-reply-thread="${selectedThread.id}">Use in console</button>
            <button class="button-secondary" data-open-thread-path="${escapeHtml(selectedThread.cwd || "")}">Open folder</button>
          </div>
        </div>
        ${
          selectedThread.cwd
            ? `
              <div class="thread-context-strip">
                <span class="pill success">Workspace</span>
                <span>${escapeHtml(selectedThread.cwd)}</span>
              </div>
            `
            : ""
        }
        ${
          replyTarget
            ? `
              <div class="thread-quote-card">
                <div class="thread-quote-label">Reply target</div>
                <div class="thread-quote-text">${escapeHtml(replyTarget)}</div>
              </div>
            `
            : ""
        }
        <div class="thread-transcript-chat">
          ${
            events.length
              ? events
                  .map((event) => `
                    <div class="thread-message-row ${event.role === "user" ? "thread-message-row-user" : "thread-message-row-other"}">
                      <article class="thread-bubble ${eventToneClass(event)}">
                        <div class="thread-event-meta">
                          <span class="thread-event-role">${escapeHtml(eventDisplayLabel(event))}</span>
                          ${event.phase ? `<span>${escapeHtml(event.phase)}</span>` : ""}
                          ${event.timestamp ? `<span>${escapeHtml(formatDateTime(event.timestamp))}</span>` : ""}
                        </div>
                        ${event.title ? `<h4 class="thread-event-title">${escapeHtml(event.title)}</h4>` : ""}
                        <div class="thread-event-text">${escapeHtml(event.text || "")}</div>
                      </article>
                    </div>
                  `)
                  .join("")
              : '<div class="empty">DeskPilot has not synced any events for this thread yet.</div>'
          }
        </div>
        <div class="thread-reply-card">
          <div class="thread-reply-header">
            <div>
              <h3>Reply in this thread</h3>
              <p>Your reply will queue on this desktop and continue the same Codex thread.</p>
            </div>
            <span class="pill">${escapeHtml(shortId(selectedThread.id))}</span>
          </div>
          ${
            replyTarget
              ? `
                <div class="thread-quote-card thread-quote-card-compact">
                  <div class="thread-quote-label">Replying to</div>
                  <div class="thread-quote-text">${escapeHtml(replyTarget)}</div>
                </div>
              `
              : ""
          }
          <div class="field">
            <label for="threadReplyInput">Reply</label>
            <textarea id="threadReplyInput" rows="4" placeholder="Ask Codex to continue from the current thread context." spellcheck="false">${escapeHtml(state.threadReplyDraft || "")}</textarea>
          </div>
          <div class="row wrap">
            <button class="button" data-send-thread-reply="${selectedThread.id}">Send reply</button>
            <button class="button-secondary" data-clear-thread-reply>Clear</button>
          </div>
        </div>
      </div>
    `
    : '<div class="empty">No Codex threads have been synced from this computer yet.</div>';

  return `
    <section class="card">
      <div class="threads-shell">
        <aside class="threads-sidebar">
          <div>
            <h2 class="section-title">Codex threads</h2>
            <p class="section-caption">
              Read and continue the real local Codex conversations from this desktop. ${escapeHtml(mirrorStatus)}
            </p>
          </div>
          <div class="field">
            <label for="threadSearchInput">Search threads</label>
            <input id="threadSearchInput" type="text" placeholder="Title, prompt, or path" value="${escapeHtml(state.threadSearch || "")}" spellcheck="false" autocomplete="off" />
          </div>
          <div class="threads-list">
          ${
            threads.length
              ? threads
                  .map(
                    (thread) => `
                      <button class="thread-list-item ${thread.id === selectedThread?.id ? "thread-selected" : ""}" data-select-thread="${thread.id}">
                        <div class="thread-list-topline">
                          <span class="pill">${escapeHtml(thread.source || "codex")}</span>
                          ${thread.liveStatus === "running" ? '<span class="pill success">Live</span>' : ""}
                          <span class="thread-list-time">${escapeHtml(formatRelativeTime(thread.updatedAt))}</span>
                        </div>
                        <h4>${escapeHtml(thread.title)}</h4>
                        <p>${escapeHtml(threadReplyTargetText(thread) || thread.cwd || "No preview available yet.")}</p>
                        ${
                          thread.lastAssistantMessage
                            ? `<div class="thread-assistant-preview">${escapeHtml(thread.lastAssistantMessage)}</div>`
                            : ""
                        }
                      </button>
                    `,
                  )
                  .join("")
              : `<div class="empty">${
                  search
                    ? "No threads match that search yet."
                    : "No Codex threads are available yet."
                }</div>`
          }
          </div>
        </aside>
        <section class="threads-detail">
          ${detail}
        </section>
      </div>
    </section>
  `;
}

function isArchivedThread(thread) {
  return Boolean(thread?.archived || thread?.archivedAt || thread?.clearedAt);
}

function renderEmulatorsSection() {
  const targets = state.emulatorTargets || [];
  const sessions = state.emulatorSessions || [];
  const activeSessions = sessions.filter((session) => session.status === "active");

  return `
    <div class="grid">
      <section class="card half">
        <h2 class="section-title">Available emulator targets</h2>
        <p class="section-caption">
          Android emulator targets support live preview and remote tap/key/text controls from the phone. iOS simulators currently stream a live preview and refresh controls.
        </p>
        <div class="list">
          ${
            targets.length
              ? targets
                  .map(
                    (target) => `
                      <div class="list-item">
                        <div class="row" style="justify-content: space-between; align-items: flex-start;">
                          <div>
                            <h4>${target.name}</h4>
                            <p>${target.platform} • ${target.state || "Unknown state"}</p>
                            <div class="row wrap" style="margin-top: 10px;">
                              <span class="pill">${target.supportsTouch ? "Touch control" : "Preview only"}</span>
                              <span class="pill">${target.supportsText ? "Text input" : "No text relay"}</span>
                            </div>
                          </div>
                          <button class="button" data-start-emulator="${target.id}" data-start-emulator-platform="${target.platform}">Start stream</button>
                        </div>
                      </div>
                    `,
                  )
                  .join("")
              : '<div class="empty">No Android emulators or iOS simulators are available on this desktop right now.</div>'
          }
        </div>
      </section>
      <section class="card half">
        <h2 class="section-title">Active emulator sessions</h2>
        <p class="section-caption">
          When a stream is active, the phone can watch it live. Android sessions also accept tap, key, and text control events from the phone.
        </p>
        <div class="list">
          ${
            activeSessions.length
              ? activeSessions
                  .map(
                    (session) => `
                      <div class="list-item">
                        <div class="row" style="justify-content: space-between; align-items: flex-start;">
                          <div>
                            <h4>${session.targetName}</h4>
                            <p>${session.platform} • ${session.frameWidth || "?"}×${session.frameHeight || "?"}</p>
                            <div class="row wrap" style="margin-top: 10px;">
                              <span class="pill">${session.supportsTouch ? "Touch enabled" : "Preview only"}</span>
                              <span class="pill">${session.status || "active"}</span>
                            </div>
                          </div>
                          <button class="button-danger" data-stop-emulator="${session.id}">Stop</button>
                        </div>
                      </div>
                    `,
                  )
                  .join("")
              : '<div class="empty">No emulator session is streaming yet.</div>'
          }
        </div>
      </section>
    </div>
  `;
}

function renderWorkspaceSection() {
  const desktop = state.desktop || {};
  const workspaces = desktop.workspaces || [];
  const compatibleApplications = getCompatibleAiApplications();
  const preferredApplication = getPreferredAiApplication();

  return `
    <div class="grid">
      <section class="card half">
        <h2 class="section-title">Saved workspaces</h2>
        <p class="section-caption">
          DeskPilot can always run inside these directories. You can also allow full unrestricted file access or keep it behind a local approval prompt.
        </p>
        <div class="list">
          ${
            workspaces.length
              ? workspaces
                  .map(
                    (workspace) => `
                      <div class="list-item">
                        <div class="row" style="justify-content: space-between;">
                          <div>
                            <h4>${workspace.name}</h4>
                            <p>${workspace.path}</p>
                          </div>
                          <div class="row wrap">
                            ${
                              preferredApplication
                                ? `<button class="button-secondary" data-open-workspace-editor="${workspace.id}">Open in ${escapeHtml(formatCompatibleAppLabel(preferredApplication))}</button>`
                                : ""
                            }
                            <button class="button-danger" data-remove-workspace="${workspace.id}">Remove</button>
                          </div>
                        </div>
                      </div>
                    `,
                  )
                  .join("")
              : '<div class="empty">No workspaces saved yet.</div>'
          }
        </div>
        <div style="margin-top: 16px;">
          <button class="button" id="addWorkspaceButton">Add workspace</button>
        </div>
      </section>
      <section class="card half">
        <div class="row" style="justify-content: space-between; align-items: flex-start;">
          <div>
            <h2 class="section-title">AI IDE compatibility</h2>
            <p class="section-caption">
              DeskPilot can open saved workspaces inside compatible editors like Cursor, VS Code, Windsurf, Zed, and JetBrains IDEs.
            </p>
          </div>
          <button class="button-secondary" id="refreshCompatibilityButton">Refresh apps</button>
        </div>
        <div class="stack">
          <div class="field">
            <label for="preferredAiApplication">Preferred editor</label>
            <select id="preferredAiApplication">
              <option value="">No preferred editor</option>
              ${compatibleApplications
                .map(
                  (application) => `
                    <option
                      value="${escapeHtml(application.integrationId || application.id || "")}"
                      ${
                        String(desktop.preferredAiApplicationId || "") ===
                        String(application.integrationId || application.id || "")
                          ? "selected"
                          : ""
                      }
                    >
                      ${escapeHtml(formatCompatibleAppLabel(application))}
                    </option>
                  `,
                )
                .join("")}
            </select>
          </div>
          <div class="list">
            ${
              compatibleApplications.length
                ? compatibleApplications
                    .map(
                      (application) => `
                        <div class="list-item">
                          <div class="row" style="justify-content: space-between; align-items: flex-start;">
                            <div>
                              <h4>${escapeHtml(formatCompatibleAppLabel(application))}</h4>
                              <p>${
                                application.aiMode
                                  ? `${escapeHtml(application.aiMode)} • `
                                  : ""
                              }${
                                application.cliCommand
                                  ? `CLI available as ${escapeHtml(application.cliCommand)}`
                                  : "Openable through the native desktop bridge"
                              }</p>
                              <div class="row wrap" style="margin-top: 10px;">
                                ${
                                  application.aiFamily
                                    ? `<span class="pill">${escapeHtml(application.aiFamily)}</span>`
                                    : ""
                                }
                                ${
                                  application.supportsWorkspaceOpen
                                    ? '<span class="pill success">Workspace ready</span>'
                                    : ""
                                }
                              </div>
                            </div>
                            <button class="button-secondary" data-launch-application="${
                              application.integrationId || application.id || ""
                            }">Open app</button>
                          </div>
                        </div>
                      `,
                    )
                    .join("")
                : '<div class="empty">No supported AI editors are installed yet. Cursor, VS Code, Windsurf, Zed, and common JetBrains IDEs will appear here automatically.</div>'
            }
          </div>
          ${
            state.agentRuntimes.length
              ? `
                <div class="list-item compact">
                  <h4>Detected agent runtimes</h4>
                  <p>${escapeHtml(
                    state.agentRuntimes
                      .map(
                        (runtime) =>
                          `${runtime.name} (${runtime.command})${
                            runtime.supportsTaskExecution ? " • runnable" : ""
                          }`,
                      )
                      .join(", "),
                  )}</p>
                </div>
              `
              : ""
          }
        </div>
      </section>
      <section class="card half">
        <h2 class="section-title">Local security defaults</h2>
        <p class="section-caption">
          You asked for the desktop app to prompt you about full unrestricted file access and dangerous actions. These controls stay local to the computer.
        </p>
        <div class="stack">
          <div class="field">
            <label for="fileAccessMode">File access</label>
            <select id="fileAccessMode">
              <option value="prompt" ${desktop.security?.fileAccessMode === "prompt" ? "selected" : ""}>Prompt when a task leaves saved workspaces</option>
              <option value="full" ${desktop.security?.fileAccessMode === "full" ? "selected" : ""}>Allow full unrestricted file access</option>
              <option value="workspaces" ${desktop.security?.fileAccessMode === "workspaces" ? "selected" : ""}>Only allow saved workspaces</option>
            </select>
          </div>
          <div class="field">
            <label for="dangerousActionMode">Dangerous actions</label>
            <select id="dangerousActionMode">
              <option value="prompt" ${desktop.security?.dangerousActionMode === "prompt" ? "selected" : ""}>Prompt before destructive or deploy actions</option>
              <option value="allow" ${desktop.security?.dangerousActionMode === "allow" ? "selected" : ""}>Allow without local approval</option>
            </select>
          </div>
          <div class="row wrap">
            <label class="row">
              <input type="checkbox" id="desktopNotifications" ${desktop.desktopNotifications ? "checked" : ""} />
              Desktop notifications
            </label>
            <label class="row">
              <input type="checkbox" id="openAtLogin" ${desktop.openAtLogin ? "checked" : ""} />
              Auto-start on login
            </label>
          </div>
          <button class="button" id="saveSecurityButton">Save desktop policy</button>
        </div>
      </section>
    </div>
  `;
}

function renderApprovalsSection() {
  const approvals = state.tasks.filter((task) => task.status === "waiting_approval");
  return `
    <section class="card">
      <h2 class="section-title">Approval queue</h2>
      <p class="section-caption">
        Tasks land here when they target folders outside your saved workspaces or include destructive actions while approval mode is enabled.
      </p>
      <div class="list">
        ${
          approvals.length
            ? approvals
                .map(
                  (task) => `
                    <div class="list-item">
                      <div class="row" style="justify-content: space-between; align-items: flex-start;">
                        <div style="flex: 1;">
                          <div class="row wrap" style="margin-bottom: 10px;">
                            ${taskStatusPill(task.status)}
                            <span class="pill">${task.sandboxMode}</span>
                          </div>
                          <h4>${task.prompt}</h4>
                          <p>${task.approvalReason || "This task needs local approval."}</p>
                          <p style="margin-top: 8px;"><strong>Path:</strong> ${task.workspacePath || task.workspaceName || "Unknown"}</p>
                        </div>
                        <div class="row wrap">
                          <button class="button" data-approve="${task.id}">Approve</button>
                          <button class="button-danger" data-deny="${task.id}">Deny</button>
                        </div>
                      </div>
                    </div>
                  `,
                )
                .join("")
            : '<div class="empty">No tasks are waiting for approval right now.</div>'
        }
      </div>
    </section>
  `;
}

function renderRunningSection() {
  const runningTasks = state.tasks.filter((task) => task.status === "running");
  const waitingTasks = state.tasks.filter((task) => task.status === "waiting_approval");
  const queuedTasks = state.tasks.filter((task) => task.status === "queued");
  const codexProcesses = state.codexProcesses || [];

  return `
    <div class="stack">
      <section class="card">
        <h2 class="section-title">Live Codex processes</h2>
        <p class="section-caption">
          This is the desktop mirror feed for active Codex work, including DeskPilot-started runs and any other visible local Codex exec processes.
        </p>
        <div class="list">
          ${
            codexProcesses.length
              ? codexProcesses
                  .map(
                    (process) => `
                      <div class="list-item">
                        <div class="row" style="justify-content: space-between; align-items: flex-start;">
                          <div style="flex: 1;">
                            <div class="row wrap" style="margin-bottom: 8px;">
                              <span class="pill ${process.source === "deskpilot" ? "success" : ""}">${escapeHtml(process.source || "codex")}</span>
                              ${process.threadId ? `<span class="pill">${escapeHtml(shortId(process.threadId))}</span>` : ""}
                              ${process.runtime ? `<span class="pill">${escapeHtml(process.runtime)}</span>` : ""}
                            </div>
                            <h4>${escapeHtml(process.command || `PID ${process.pid}`)}</h4>
                            <p>${escapeHtml(process.cwd || "Codex process detected locally.")}</p>
                          </div>
                          <div class="pill">PID ${escapeHtml(String(process.pid || ""))}</div>
                        </div>
                      </div>
                    `,
                  )
                  .join("")
              : '<div class="empty">No live Codex processes are visible right now.</div>'
          }
        </div>
      </section>
      ${renderTaskListSection({
        title: "Running now",
        caption:
          "Live Codex work stays here while it is actively executing on this desktop. Unrelated prompts can all run at the same time.",
        tasks: runningTasks,
        emptyMessage: "No Codex runs are active right now.",
      })}
      ${renderTaskListSection({
        title: "Waiting for approval",
        caption:
          "These runs are paused until you approve or reject them locally. Queued follow-ups will stay behind them automatically.",
        tasks: waitingTasks,
        emptyMessage: "Nothing is waiting for local approval.",
      })}
      ${renderTaskListSection({
        title: "Waiting to start",
        caption:
          "These prompts are blocked by approval or thread-sync dependencies, not by other unrelated runs.",
        tasks: queuedTasks,
        emptyMessage: "Nothing is waiting on approval or thread sync right now.",
      })}
    </div>
  `;
}

function renderTasksSection() {
  return renderTaskListSection({
    title: "Recent tasks",
    caption:
      "The phone app streams prompts here through Firebase, and the desktop pushes status changes back to it.",
    tasks: state.tasks,
    emptyMessage: "No tasks have been sent to this desktop yet.",
  });
}

function renderAuth(focusedInput = null) {
  $app.innerHTML = `
    <div class="auth-shell">
      <div class="auth-card">
        <section class="auth-intro">
          <div class="brand-title">DeskPilot</div>
          <h1>Control Codex from your phone, through your own desktop.</h1>
          <p>
            DeskPilot uses Firebase for identity, same-account device sync, task relay, and push notifications. Your computer keeps the actual file-system access and execution locally.
          </p>
          <ul>
            <li>Stable cloud relay instead of temporary tunnels</li>
            <li>Automatic connection when your phone and desktop use the same account</li>
            <li>Local prompts for unrestricted file access and dangerous actions</li>
            <li>Push notifications back to the phone when tasks finish</li>
          </ul>
        </section>
        <section class="auth-form">
          <h2 class="section-title">${state.authMode === "sign-in" ? "Sign in" : "Create account"}</h2>
          <p class="section-caption">Use the same email here and on the mobile app so your devices connect automatically.</p>
          <div class="stack">
            <div class="field">
              <label for="authEmail">Email</label>
              <input id="authEmail" type="email" placeholder="you@example.com" value="${escapeHtml(state.authEmail || "")}" spellcheck="false" autocomplete="username" />
            </div>
            <div class="field">
              <label for="authPassword">Password</label>
              <input id="authPassword" type="password" placeholder="Minimum 6 characters" value="${escapeHtml(state.authPassword || "")}" spellcheck="false" autocomplete="current-password" />
            </div>
            <div class="row wrap">
              <button class="button" id="authSubmitButton" ${state.authSubmitting ? "disabled" : ""}>${state.authSubmitting ? "Working..." : state.authMode === "sign-in" ? "Sign in" : "Create account"}</button>
              <button class="button-secondary" id="authResetButton" ${state.authSubmitting ? "disabled" : ""}>Reset local sign-in</button>
            </div>
            <div class="divider"></div>
            <p style="margin: 0;">
              ${state.authMode === "sign-in" ? "Need an account?" : "Already have an account?"}
              <span class="muted-link" id="toggleAuthMode">${state.authMode === "sign-in" ? "Create one" : "Sign in instead"}</span>
            </p>
            <p id="authError" style="margin: 0; color: #ffd6df;">${escapeHtml(state.authError || "")}</p>
          </div>
        </section>
      </div>
    </div>
  `;

  document.getElementById("toggleAuthMode")?.addEventListener("click", () => {
    state.authMode = state.authMode === "sign-in" ? "sign-up" : "sign-in";
    state.authError = "";
    render();
  });

  document.getElementById("authEmail")?.addEventListener("input", (event) => {
    state.authEmail = event.target.value || "";
  });
  document.getElementById("authEmail")?.addEventListener("focus", () => {
    state.activeEditorId = "authEmail";
  });
  document.getElementById("authEmail")?.addEventListener("blur", () => {
    if (state.activeEditorId === "authEmail") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("authPassword")?.addEventListener("input", (event) => {
    state.authPassword = event.target.value || "";
  });
  document.getElementById("authPassword")?.addEventListener("focus", () => {
    state.activeEditorId = "authPassword";
  });
  document.getElementById("authPassword")?.addEventListener("blur", () => {
    if (state.activeEditorId === "authPassword") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("authSubmitButton")?.addEventListener("click", () => {
    handleAuthSubmit().catch(console.error);
  });
  document.getElementById("authPassword")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAuthSubmit().catch(console.error);
    }
  });
  document.getElementById("authEmail")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAuthSubmit().catch(console.error);
    }
  });
  document.getElementById("authResetButton")?.addEventListener("click", () => {
    handleAuthReset().catch(console.error);
  });

  requestAnimationFrame(() => {
    if (restoreFocusedInputState(focusedInput)) {
      return;
    }
    const emailField = document.getElementById("authEmail");
    if (emailField && document.activeElement !== emailField) {
      emailField.focus();
    }
  });
}

async function handleAuthSubmit() {
  const email =
    document.getElementById("authEmail")?.value?.trim() || state.authEmail.trim();
  const password =
    document.getElementById("authPassword")?.value?.trim() || state.authPassword.trim();
  if (!email || !password) {
    state.authError = "Enter both email and password.";
    render();
    return;
  }

  try {
    state.authSubmitting = true;
    state.authError = "";
    state.authEmail = email;
    state.authPassword = password;
    render();
    await authPersistenceReady;
    if (state.authMode === "sign-in") {
      await signInWithEmailAndPassword(auth, email, password);
    } else {
      await createUserWithEmailAndPassword(auth, email, password);
    }
  } catch (error) {
    state.authError = error.message || "Authentication failed.";
    render();
  } finally {
    state.authSubmitting = false;
    render();
  }
}

async function handleAuthReset() {
  try {
    state.authSubmitting = true;
    state.authError = "";
    render();
    await window.desktopApi.resetAuthStorage();
    state.authError = "DeskPilot cleared the local sign-in cache. Try signing in again.";
    state.authPassword = "";
  } catch (error) {
    state.authError =
      error?.message || "DeskPilot could not reset the local sign-in cache.";
  } finally {
    state.authSubmitting = false;
    render();
  }
}

function bindCommonEvents() {
  document.querySelectorAll("[data-nav]").forEach((button) => {
    button.addEventListener("click", () => {
      state.mode = button.dataset.nav;
      render();
    });
  });

  document.getElementById("signOutButton")?.addEventListener("click", async () => {
    await markDesktopOffline("Signed out from the desktop app.");
    await signOut(auth);
  });

  document.getElementById("openHostingButton")?.addEventListener("click", () => {
    window.desktopApi.openExternal("https://deskpilot-1fad9.web.app");
  });

  document.getElementById("refreshPairingButton")?.addEventListener("click", createPairingSession);
  document.getElementById("copyPairingButton")?.addEventListener("click", async () => {
    const currentSession = state.pairingSessions[0];
    if (!currentSession) {
      return;
    }
    await navigator.clipboard.writeText(currentSession.url);
  });

  document.getElementById("addWorkspaceButton")?.addEventListener("click", async () => {
    const workspace = await window.desktopApi.chooseWorkspace();
    if (!workspace) {
      return;
    }
    await syncDesktopDoc({
      workspaces: await readDesktopWorkspaces(),
    });
  });

  document.getElementById("saveSecurityButton")?.addEventListener("click", saveDesktopSettings);
  document.getElementById("saveSecurityButton")?.addEventListener("mousedown", () => {
    beginInteractionLock(2500);
  });
  document.getElementById("refreshCompatibilityButton")?.addEventListener("click", async () => {
    try {
      await refreshInstalledApplications();
    } catch (error) {
      window.alert(error?.message || "DeskPilot could not refresh compatible apps.");
    }
  });

  document.getElementById("desktopPromptInput")?.addEventListener("input", (event) => {
    state.desktopPrompt = event.target.value;
  });
  document.getElementById("desktopPromptInput")?.addEventListener("focus", () => {
    state.activeEditorId = "desktopPromptInput";
  });
  document.getElementById("desktopPromptInput")?.addEventListener("blur", () => {
    if (state.activeEditorId === "desktopPromptInput") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("threadSearchInput")?.addEventListener("input", (event) => {
    state.threadSearch = event.target.value || "";
    render();
  });
  document.getElementById("threadSearchInput")?.addEventListener("focus", () => {
    state.activeEditorId = "threadSearchInput";
  });
  document.getElementById("threadSearchInput")?.addEventListener("blur", () => {
    if (state.activeEditorId === "threadSearchInput") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("threadReplyInput")?.addEventListener("input", (event) => {
    state.threadReplyDraft = event.target.value || "";
  });
  document.getElementById("threadReplyInput")?.addEventListener("focus", () => {
    state.activeEditorId = "threadReplyInput";
  });
  document.getElementById("threadReplyInput")?.addEventListener("blur", () => {
    if (state.activeEditorId === "threadReplyInput") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("desktopPromptWorkspace")?.addEventListener("change", (event) => {
    beginInteractionLock();
    state.desktopPromptWorkspaceId = event.target.value;
  });
  document.getElementById("desktopPromptWorkspace")?.addEventListener("focus", () => {
    state.activeEditorId = "desktopPromptWorkspace";
  });
  document.getElementById("desktopPromptWorkspace")?.addEventListener("blur", () => {
    if (state.activeEditorId === "desktopPromptWorkspace") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("desktopPromptSandbox")?.addEventListener("change", (event) => {
    beginInteractionLock();
    state.desktopPromptSandbox = event.target.value;
  });
  document.getElementById("desktopPromptSandbox")?.addEventListener("focus", () => {
    state.activeEditorId = "desktopPromptSandbox";
  });
  document.getElementById("desktopPromptSandbox")?.addEventListener("blur", () => {
    if (state.activeEditorId === "desktopPromptSandbox") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("desktopPromptRuntime")?.addEventListener("change", (event) => {
    beginInteractionLock();
    const selectedRuntimeId = normalizeAgentRuntimeId(event.target.value);
    state.desktopPromptAgentRuntimeId = selectedRuntimeId;
    state.desktop = {
      ...(state.desktop || {}),
      preferredAgentRuntimeId: selectedRuntimeId,
    };
    persistPreferredAgentRuntime(selectedRuntimeId).catch(console.error);
  });
  document.getElementById("desktopPromptRuntime")?.addEventListener("focus", () => {
    state.activeEditorId = "desktopPromptRuntime";
  });
  document.getElementById("desktopPromptRuntime")?.addEventListener("blur", () => {
    if (state.activeEditorId === "desktopPromptRuntime") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("fileAccessMode")?.addEventListener("change", (event) => {
    beginInteractionLock();
    state.desktop = {
      ...(state.desktop || {}),
      security: {
        ...((state.desktop || {}).security || {}),
        fileAccessMode: event.target.value,
      },
    };
  });
  document.getElementById("fileAccessMode")?.addEventListener("focus", () => {
    state.activeEditorId = "fileAccessMode";
  });
  document.getElementById("fileAccessMode")?.addEventListener("blur", () => {
    if (state.activeEditorId === "fileAccessMode") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("dangerousActionMode")?.addEventListener("change", (event) => {
    beginInteractionLock();
    state.desktop = {
      ...(state.desktop || {}),
      security: {
        ...((state.desktop || {}).security || {}),
        dangerousActionMode: event.target.value,
      },
    };
  });
  document.getElementById("dangerousActionMode")?.addEventListener("focus", () => {
    state.activeEditorId = "dangerousActionMode";
  });
  document.getElementById("dangerousActionMode")?.addEventListener("blur", () => {
    if (state.activeEditorId === "dangerousActionMode") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("desktopNotifications")?.addEventListener("change", (event) => {
    beginInteractionLock();
    state.desktop = {
      ...(state.desktop || {}),
      desktopNotifications: event.target.checked,
    };
  });
  document.getElementById("desktopNotifications")?.addEventListener("focus", () => {
    state.activeEditorId = "desktopNotifications";
  });
  document.getElementById("desktopNotifications")?.addEventListener("blur", () => {
    if (state.activeEditorId === "desktopNotifications") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("openAtLogin")?.addEventListener("change", (event) => {
    beginInteractionLock();
    state.desktop = {
      ...(state.desktop || {}),
      openAtLogin: event.target.checked,
    };
  });
  document.getElementById("openAtLogin")?.addEventListener("focus", () => {
    state.activeEditorId = "openAtLogin";
  });
  document.getElementById("openAtLogin")?.addEventListener("blur", () => {
    if (state.activeEditorId === "openAtLogin") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("preferredAiApplication")?.addEventListener("change", (event) => {
    beginInteractionLock();
    state.desktop = {
      ...(state.desktop || {}),
      preferredAiApplicationId: event.target.value || "",
    };
  });
  document.getElementById("preferredAiApplication")?.addEventListener("focus", () => {
    state.activeEditorId = "preferredAiApplication";
  });
  document.getElementById("preferredAiApplication")?.addEventListener("blur", () => {
    if (state.activeEditorId === "preferredAiApplication") {
      state.activeEditorId = "";
    }
    flushDeferredRenderSoon();
  });

  document.getElementById("desktopPromptSendButton")?.addEventListener("click", async () => {
    try {
      await createDesktopTask({
        prompt: state.desktopPrompt,
        workspaceId: state.desktopPromptWorkspaceId,
        sandboxMode: state.desktopPromptSandbox,
        agentRuntimeId: state.desktopPromptAgentRuntimeId,
        resumeSessionId: state.desktopContinueSessionId,
        resumeSessionRuntimeId: state.desktopContinueSessionRuntimeId,
        resumeThreadId: state.desktopContinueThreadId,
        replyToTaskId: state.desktopContinueTaskId,
        replyToPrompt: state.desktopContinuePrompt,
      });
      state.desktopPrompt = "";
      state.desktopContinueSessionId = "";
      state.desktopContinueSessionRuntimeId = "";
      state.desktopContinueThreadId = "";
      state.desktopContinueTaskId = "";
      state.desktopContinuePrompt = "";
      state.mode = "tasks";
      render();
    } catch (error) {
      window.alert(error?.message || "DeskPilot could not queue that prompt.");
    }
  });

  document.getElementById("desktopPromptClearButton")?.addEventListener("click", () => {
    state.desktopPrompt = "";
    state.desktopContinueSessionId = "";
    state.desktopContinueSessionRuntimeId = "";
    state.desktopContinueThreadId = "";
    state.desktopContinueTaskId = "";
    state.desktopContinuePrompt = "";
    render();
  });

  document.getElementById("clearDesktopContinueButton")?.addEventListener("click", () => {
    state.desktopContinueSessionId = "";
    state.desktopContinueSessionRuntimeId = "";
    state.desktopContinueThreadId = "";
    state.desktopContinueTaskId = "";
    state.desktopContinuePrompt = "";
    render();
  });

  document.querySelectorAll("[data-remove-workspace]").forEach((button) => {
    button.addEventListener("click", async () => {
      await window.desktopApi.removeWorkspace(button.dataset.removeWorkspace);
      await syncDesktopDoc({
        workspaces: await readDesktopWorkspaces(),
      });
    });
  });

  document.querySelectorAll("[data-open-workspace-editor]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await openWorkspaceInPreferredEditor(button.dataset.openWorkspaceEditor);
      } catch (error) {
        window.alert(error?.message || "DeskPilot could not open that workspace in the preferred editor.");
      }
    });
  });

  document.querySelectorAll("[data-launch-application]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await launchCompatibleApplication(button.dataset.launchApplication);
      } catch (error) {
        window.alert(error?.message || "DeskPilot could not launch that application.");
      }
    });
  });

  document.querySelectorAll("[data-unpair]").forEach((button) => {
    button.addEventListener("click", () => disconnectMobile(button.dataset.unpair));
  });

  document.querySelectorAll("[data-approve]").forEach((button) => {
    button.addEventListener("click", () => approveTask(button.dataset.approve));
  });

  document.querySelectorAll("[data-deny]").forEach((button) => {
    button.addEventListener("click", () => denyTask(button.dataset.deny));
  });

  document.querySelectorAll("[data-cancel]").forEach((button) => {
    button.addEventListener("click", async () => {
      await cancelTaskRecord(button.dataset.cancel, "Cancelled locally on the desktop.");
    });
  });

  document.querySelectorAll("[data-continue-task]").forEach((button) => {
    button.addEventListener("click", () => {
      const task = state.tasks.find((entry) => entry.id === button.dataset.continueTask);
      if (!task) {
        return;
      }
      if (!taskCanQueueReply(task)) {
        window.alert("DeskPilot cannot queue a reply for this task anymore.");
        return;
      }
      state.desktopContinueSessionId = taskSessionId(task);
      state.desktopContinueSessionRuntimeId = taskSessionRuntimeId(task);
      state.desktopContinueThreadId =
        taskSessionRuntimeId(task) === DEFAULT_TASK_RUNTIME_ID
          ? taskSessionId(task)
          : "";
      state.desktopContinueTaskId = task.id;
      state.desktopContinuePrompt =
        task.finalMessage || task.replyToPrompt || task.prompt || "";
      state.desktopPromptWorkspaceId = task.workspaceId || state.desktopPromptWorkspaceId;
      state.desktopPromptSandbox = state.desktopPromptSandbox || "danger-full-access";
      state.mode = "overview";
      render();
    });
  });

  document.querySelectorAll("[data-select-thread]").forEach((button) => {
    button.addEventListener("click", () => {
      selectCodexThread(button.dataset.selectThread);
      render();
    });
  });

  document.querySelectorAll("[data-reply-thread]").forEach((button) => {
    button.addEventListener("click", () => {
      const thread = state.codexThreads.find((entry) => entry.id === button.dataset.replyThread);
      if (!thread) {
        return;
      }
      state.desktopContinueThreadId = thread.id;
      state.desktopContinueSessionId = thread.id;
      state.desktopContinueSessionRuntimeId = DEFAULT_TASK_RUNTIME_ID;
      state.desktopContinueTaskId = "";
      state.desktopContinuePrompt = threadReplyTargetText(thread);
      state.desktopPromptWorkspaceId = "";
      state.mode = "overview";
      render();
    });
  });

  document.querySelectorAll("[data-send-thread-reply]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await sendThreadReply(button.dataset.sendThreadReply);
        render();
      } catch (error) {
        window.alert(error?.message || "DeskPilot could not send that thread reply.");
      }
    });
  });

  document.querySelectorAll("[data-clear-thread-reply]").forEach((button) => {
    button.addEventListener("click", () => {
      state.threadReplyDraft = "";
      render();
    });
  });

  document.querySelectorAll("[data-open-thread-path]").forEach((button) => {
    button.addEventListener("click", async () => {
      const targetPath = button.dataset.openThreadPath;
      if (!targetPath) {
        return;
      }
      try {
        await window.desktopApi.revealPath(targetPath);
      } catch (error) {
        window.alert(error?.message || "DeskPilot could not open that thread path.");
      }
    });
  });

  document.querySelectorAll("[data-start-emulator]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        const session = await window.desktopApi.startEmulatorSession({
          ownerUid: state.user.uid,
          desktopDeviceId: state.desktop.deviceId,
          platform: button.dataset.startEmulatorPlatform,
          targetId: button.dataset.startEmulator,
        });
        await upsertEmulatorSession(session);
      } catch (error) {
        window.alert(error?.message || "DeskPilot could not start that emulator stream.");
      }
    });
  });

  document.querySelectorAll("[data-stop-emulator]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await window.desktopApi.stopEmulatorSession(button.dataset.stopEmulator);
        await markEmulatorSessionStopped(button.dataset.stopEmulator, "Stopped from the desktop app.");
      } catch (error) {
        window.alert(error?.message || "DeskPilot could not stop that emulator stream.");
      }
    });
  });
}

async function launchCompatibleApplication(applicationId, workspacePath = "") {
  const compatibleApplication = getCompatibleAiApplications().find(
    (application) =>
      application.integrationId === applicationId || application.id === applicationId,
  );
  if (!compatibleApplication) {
    throw new Error("That compatible editor is no longer available.");
  }

  return window.desktopApi.launchApplication({
    applicationId: compatibleApplication.integrationId || compatibleApplication.id,
    appName: compatibleApplication.name,
    appPath: compatibleApplication.path || "",
    workspacePath,
  });
}

async function openWorkspaceInPreferredEditor(workspaceId) {
  const workspaces = state.desktop?.workspaces || [];
  const workspace = workspaces.find((entry) => entry.id === workspaceId);
  if (!workspace?.path) {
    throw new Error("That workspace is no longer available.");
  }

  const preferredApplication = getPreferredAiApplication();
  if (!preferredApplication) {
    throw new Error("Choose a preferred editor first.");
  }

  await launchCompatibleApplication(
    preferredApplication.integrationId || preferredApplication.id,
    workspace.path,
  );
}

async function persistPreferredAgentRuntime(runtimeId) {
  const preferredAgentRuntimeId = normalizeAgentRuntimeId(runtimeId);
  const desktop = await window.desktopApi.updateSettings({
    preferredAgentRuntimeId,
  });

  state.desktop = {
    ...(state.desktop || {}),
    ...desktop,
    preferredAgentRuntimeId,
  };
  state.desktopPromptAgentRuntimeId = preferredAgentRuntimeId;
  state.agentRuntimes = desktop.agentRuntimes || state.agentRuntimes;
  await syncDesktopDoc({
    preferredAgentRuntimeId,
    agentRuntimes: desktop.agentRuntimes || state.agentRuntimes,
  });
  render();
}

async function saveDesktopSettings() {
  const fileAccessMode = document.getElementById("fileAccessMode")?.value || "prompt";
  const dangerousActionMode = document.getElementById("dangerousActionMode")?.value || "prompt";
  const desktopNotifications = document.getElementById("desktopNotifications")?.checked ?? true;
  const openAtLogin = document.getElementById("openAtLogin")?.checked ?? true;
  const preferredAiApplicationId =
    document.getElementById("preferredAiApplication")?.value || "";
  const preferredAgentRuntimeId = normalizeAgentRuntimeId(
    state.desktop?.preferredAgentRuntimeId || state.desktopPromptAgentRuntimeId,
  );

  const desktop = await window.desktopApi.updateSettings({
    security: {
      fileAccessMode,
      dangerousActionMode,
    },
    desktopNotifications,
    openAtLogin,
    preferredAiApplicationId,
    preferredAgentRuntimeId,
  });

  state.desktop = desktop;
  state.installedApplications = desktop.installedApplications || state.installedApplications;
  state.agentRuntimes = desktop.agentRuntimes || state.agentRuntimes;
  await syncDesktopDoc({
    workspaces: desktop.workspaces,
    security: desktop.security,
    desktopNotifications,
    openAtLogin,
    preferredAiApplicationId,
    preferredAgentRuntimeId,
    agentRuntimes: desktop.agentRuntimes || state.agentRuntimes,
    aiCompatibleApplications: getCompatibleAiApplications(),
  });
  render();
}

async function readDesktopWorkspaces() {
  const desktop = await window.desktopApi.getLocalState();
  state.desktop = desktop;
  state.desktopPromptAgentRuntimeId = normalizeTaskExecutionRuntime({
    requestedAgentRuntimeId:
      state.desktopPromptAgentRuntimeId || desktop.preferredAgentRuntimeId,
    preferredAgentRuntimeId: desktop.preferredAgentRuntimeId || "",
    runtimes: desktop.agentRuntimes || [],
    defaultAgentRuntimeId: DEFAULT_TASK_RUNTIME_ID,
  });
  return desktop.workspaces || [];
}

async function disconnectMobile(installationId) {
  const desktopId = state.desktop?.deviceId;
  if (!desktopId) {
    return;
  }

  const desktopRef = doc(db, "desktopDevices", desktopId);
  const mobileRef = doc(db, "mobileInstallations", installationId);
  await Promise.all([
    updateDoc(desktopRef, {
      pairedInstallationIds: arrayRemove(installationId),
      updatedAt: serverTimestamp(),
    }),
    updateDoc(mobileRef, {
      pairedDesktopIds: arrayRemove(desktopId),
      updatedAt: serverTimestamp(),
    }),
  ]);
}

async function createPairingSession() {
  if (!state.user || !state.desktop) {
    return;
  }

  try {
    await syncDesktopDoc({
      workspaces: state.desktop.workspaces,
      security: state.desktop.security,
      desktopNotifications: state.desktop.desktopNotifications,
      openAtLogin: state.desktop.openAtLogin,
      runWhenLocked: state.desktop.runWhenLocked,
    });

    const expiresAt = Timestamp.fromDate(new Date(Date.now() + 10 * 60 * 1000));
    const sessionRef = await addDoc(collection(db, "pairingSessions"), {
      ownerUid: state.user.uid,
      desktopDeviceId: state.desktop.deviceId,
      state: "pending",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      expiresAt,
    });

    const url = `https://deskpilot-1fad9.web.app/pair?session=${sessionRef.id}&desktop=${state.desktop.deviceId}`;
    const qrDataUrl = await window.desktopApi.generateQr(url);
    state.pairingSessions = [
      {
        id: sessionRef.id,
        url,
        qrDataUrl,
        expiresAt: expiresAt.toDate().toLocaleString(),
      },
    ];
    state.mode = "pairing";
    render();
  } catch (error) {
    console.error("DeskPilot pairing session failed", error);
    window.alert(error?.message || "DeskPilot could not create a pairing session. Please try again.");
  }
}

async function ensureSignedInUser(user) {
  let desktop = await window.desktopApi.getLocalState();

  const bootstrapDesktop = async () => {
    state.desktop = desktop;
    state.desktopLiveStream = desktop.desktopLiveStream || null;
    state.installedApplications = desktop.installedApplications || [];
    state.agentRuntimes = desktop.agentRuntimes || [];
    state.desktopPromptAgentRuntimeId = normalizeTaskExecutionRuntime({
      requestedAgentRuntimeId:
        state.desktopPromptAgentRuntimeId || desktop.preferredAgentRuntimeId,
      preferredAgentRuntimeId: desktop.preferredAgentRuntimeId || "",
      runtimes: desktop.agentRuntimes || [],
      defaultAgentRuntimeId: DEFAULT_TASK_RUNTIME_ID,
    });
    state.desktopPromptWorkspaceId =
      state.desktopPromptWorkspaceId || desktop.workspaces?.[0]?.id || null;
    const userRef = doc(db, "users", user.uid);

    await setDoc(
      userRef,
      {
        email: user.email,
        displayName: user.email?.split("@")[0] || "DeskPilot user",
        updatedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      },
      { merge: true },
    );

    const userSnapshot = await getDoc(userRef);
    await setDoc(
      userRef,
      {
        activeDesktopId: desktop.deviceId,
        activeDesktopUpdatedAt: serverTimestamp(),
        activeDesktopHeartbeatAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    await syncDesktopDoc({
      workspaces: desktop.workspaces,
      security: desktop.security,
      desktopNotifications: desktop.desktopNotifications,
      openAtLogin: desktop.openAtLogin,
      runWhenLocked: desktop.runWhenLocked,
      desktopLiveStream: state.desktopLiveStream,
      installedApplications: state.installedApplications,
      aiCompatibleApplications: getCompatibleAiApplications(),
      agentRuntimes: state.agentRuntimes,
      preferredAiApplicationId: desktop.preferredAiApplicationId || "",
    });
    await cleanupDuplicateDesktopDocs(user.uid, desktop);
    await recoverDesktopTasks(desktop.taskRunner?.activeTaskIds || []);

    await syncActiveDesktopStream();
    await refreshInstalledApplications();
    await syncActiveEmulatorSessions();
    subscribeDesktopCollections(user.uid, desktop.deviceId);
    startDesktopHeartbeat();
    startEmulatorTargetSync();
    startCodexThreadSync();
  };

  try {
    await bootstrapDesktop();
  } catch (error) {
    const code = String(error?.code || "");
    const message = String(error?.message || "");
    const isPermissionProblem =
      code.includes("permission-denied") ||
      /missing or insufficient permissions/i.test(message);
    if (!isPermissionProblem) {
      throw error;
    }

    desktop = await window.desktopApi.resetDesktopIdentity();
    await bootstrapDesktop();
  }
}

async function syncDesktopDoc(extra = {}) {
  const desktop = state.desktop || (await window.desktopApi.getLocalState());
  const compatibleApplications =
    extra.aiCompatibleApplications ?? getCompatibleAiApplications();
  const deviceRef = doc(db, "desktopDevices", desktop.deviceId);
  await setDoc(
    deviceRef,
    {
      ownerUid: state.user.uid,
      name: desktop.deviceName,
      platform: desktop.platform || "desktop",
      workspaces: extra.workspaces || desktop.workspaces || [],
      security: extra.security || desktop.security || {},
      desktopNotifications:
        extra.desktopNotifications ?? desktop.desktopNotifications ?? true,
      openAtLogin: extra.openAtLogin ?? desktop.openAtLogin ?? true,
      runWhenLocked: extra.runWhenLocked ?? desktop.runWhenLocked ?? true,
      supportsCustomPaths: (extra.security || desktop.security || {}).fileAccessMode !== "workspaces",
      desktopLiveStream:
        extra.desktopLiveStream !== undefined
          ? extra.desktopLiveStream
          : state.desktopLiveStream ?? desktop.desktopLiveStream ?? deleteField(),
      codexMirror:
        extra.codexMirror !== undefined
          ? extra.codexMirror
          : state.codexMirror ?? desktop.codexMirror ?? deleteField(),
      runningCodexProcesses:
        extra.runningCodexProcesses !== undefined
          ? extra.runningCodexProcesses
          : state.codexProcesses ?? desktop.runningCodexProcesses ?? [],
      emulatorTargets: extra.emulatorTargets ?? state.emulatorTargets ?? [],
      installedApplications:
        extra.installedApplications ?? state.installedApplications ?? desktop.installedApplications ?? [],
      aiCompatibleApplications: compatibleApplications,
      agentRuntimes: extra.agentRuntimes ?? state.agentRuntimes ?? desktop.agentRuntimes ?? [],
      preferredAiApplicationId:
        extra.preferredAiApplicationId ??
        state.desktop?.preferredAiApplicationId ??
        desktop.preferredAiApplicationId ??
        "",
      preferredAgentRuntimeId:
        extra.preferredAgentRuntimeId ??
        state.desktop?.preferredAgentRuntimeId ??
        desktop.preferredAgentRuntimeId ??
        DEFAULT_TASK_RUNTIME_ID,
      status: "online",
      online: true,
      codexCommand: desktop.taskRunner?.codexCommand || desktop.codexCommand || "codex",
      pairedInstallationIds: state.desktopDoc?.pairedInstallationIds || [],
      updatedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true },
  );
}

async function syncDesktopPresence() {
  if (!state.user || !state.desktop) {
    return;
  }

  await Promise.all([
    setDoc(
      doc(db, "desktopDevices", state.desktop.deviceId),
      {
        ownerUid: state.user.uid,
        name: state.desktop.deviceName,
        platform: state.desktop.platform || "desktop",
        status: "online",
        online: true,
        updatedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
      },
      { merge: true },
    ),
    setDoc(
      doc(db, "users", state.user.uid),
      {
        activeDesktopId: state.desktop.deviceId,
        activeDesktopUpdatedAt: serverTimestamp(),
        activeDesktopHeartbeatAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ),
  ]);
}

async function markDesktopOffline(reason = "") {
  if (!state.user || !state.desktop) {
    return;
  }

  const payload = {
    status: "offline",
    online: false,
    updatedAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
  };

  if (reason) {
    payload.offlineReason = reason;
  }

  await setDoc(doc(db, "desktopDevices", state.desktop.deviceId), payload, {
    merge: true,
  });

  const userRef = doc(db, "users", state.user.uid);
  const userSnapshot = await getDoc(userRef);
  if (userSnapshot.data()?.activeDesktopId === state.desktop.deviceId) {
    await setDoc(
      userRef,
      {
        activeDesktopId: deleteField(),
        activeDesktopUpdatedAt: serverTimestamp(),
        activeDesktopHeartbeatAt: deleteField(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }
}

async function cleanupDuplicateDesktopDocs(ownerUid, desktop) {
  const snapshot = await getDocs(
    query(collection(db, "desktopDevices"), where("ownerUid", "==", ownerUid), limit(40)),
  );
  const batch = writeBatch(db);

  snapshot.docs.forEach((docSnap) => {
    if (docSnap.id === desktop.deviceId) {
      return;
    }
    if (docSnap.data().name !== desktop.deviceName) {
      return;
    }

    batch.set(
      doc(db, "desktopDevices", docSnap.id),
      {
        status: "offline",
        online: false,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  });

  await batch.commit();
}

async function recoverDesktopTasks(activeTaskIds = []) {
  if (!state.user || !state.desktop) {
    return;
  }

  const activeTaskSet = new Set(
    (Array.isArray(activeTaskIds) ? activeTaskIds : [activeTaskIds])
      .map((taskId) => String(taskId || "").trim())
      .filter(Boolean),
  );
  const snapshot = await getDocs(
    query(collection(db, "desktopTasks"), where("ownerUid", "==", state.user.uid), limit(80)),
  );
  const batch = writeBatch(db);

  snapshot.docs.forEach((docSnap) => {
    const data = docSnap.data();
    if (data.desktopDeviceId !== state.desktop.deviceId) {
      return;
    }
    if (data.status === "running" && !activeTaskSet.has(docSnap.id)) {
      batch.set(
        doc(db, "desktopTasks", docSnap.id),
        {
          status: "cancelled",
          error: "DeskPilot restarted before this task finished.",
          completedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      return;
    }

    if (data.status === "running" && activeTaskSet.has(docSnap.id)) {
      state.processingTasks.add(docSnap.id);
    }
  });

  await batch.commit();
}

function stopCodexThreadSync() {
  if (codexThreadSyncTimer) {
    clearInterval(codexThreadSyncTimer);
    codexThreadSyncTimer = null;
  }
}

function subscribeCodexThreadEvents(threadId) {
  codexThreadEventsUnsubscribe?.();
  codexThreadEventsUnsubscribe = null;

  if (!threadId) {
    state.codexThreadEvents = [];
    return;
  }

  const eventsQuery = query(
    collection(db, "codexThreads", threadId, "events"),
    orderBy("ordinal", "asc"),
    limit(300),
  );

  codexThreadEventsUnsubscribe = onSnapshot(eventsQuery, (snapshot) => {
    state.codexThreadEvents = snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));
    render();
  });
}

function selectCodexThread(threadId) {
  if (!threadId || state.selectedCodexThreadId === threadId) {
    return;
  }
  state.selectedCodexThreadId = threadId;
  state.threadReplyDraft = "";
  subscribeCodexThreadEvents(threadId);
}

function runningTaskByThreadId() {
  return new Map(
    state.tasks
      .filter((task) => taskCountsAsRunning(task) && String(task.threadId || "").trim())
      .map((task) => [String(task.threadId || "").trim(), task]),
  );
}

function timestampMillis(value) {
  if (!value) {
    return 0;
  }
  if (typeof value?.toDate === "function") {
    return value.toDate().getTime();
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

async function upsertCodexThreadSnapshot(thread, activeTask = null) {
  const threadRef = doc(db, "codexThreads", thread.id);
  const existingThread = state.codexThreads.find((entry) => entry.id === thread.id) || null;
  const existingMtimeMs = Number(existingThread?.sessionMtimeMs || 0);
  const nextMtimeMs = Number(thread.sessionMtimeMs || 0);
  const existingEventCount = Number(existingThread?.eventCount || 0);
  const nextEventCount = Number(thread.eventCount || 0);
  const existingLastUser = String(existingThread?.lastUserMessage || "");
  const existingLastAssistant = String(existingThread?.lastAssistantMessage || "");
  const nextLastUser = String(thread.lastUserMessage || "");
  const nextLastAssistant = String(thread.lastAssistantMessage || "");
  const becameLive = existingThread?.liveStatus !== "running" && !!activeTask;
  const wasArchived = existingThread?.archived === true;
  const archivedAtMillis = timestampMillis(existingThread?.archivedAt);
  const sourceUpdatedAtMillis = timestampMillis(thread.updatedAt);
  const threadContentChanged =
    !existingThread ||
    nextMtimeMs > existingMtimeMs ||
    nextEventCount !== existingEventCount ||
    nextLastUser !== existingLastUser ||
    nextLastAssistant !== existingLastAssistant;
  const archivedThreadHasNewerLocalActivity = wasArchived && nextMtimeMs > archivedAtMillis;
  const shouldRestoreArchivedThread =
    wasArchived &&
    (threadContentChanged ||
      becameLive ||
      archivedThreadHasNewerLocalActivity ||
      sourceUpdatedAtMillis > archivedAtMillis);
  const updatedAtValue = thread.updatedAt
    ? Timestamp.fromDate(new Date(thread.updatedAt))
    : existingThread?.updatedAt || serverTimestamp();
  const archivedPatch = shouldRestoreArchivedThread
    ? {
        archived: false,
        archivedAt: deleteField(),
        archivedBy: deleteField(),
        archivedInstallationId: deleteField(),
      }
    : {};
  await setDoc(
    threadRef,
    {
      ownerUid: state.user.uid,
      desktopDeviceId: state.desktop.deviceId,
      title: thread.title,
      cwd: thread.cwd || "",
      source: thread.source || "",
      modelProvider: thread.modelProvider || "",
      cliVersion: thread.cliVersion || "",
      originator: thread.originator || "",
      sessionPath: thread.sessionPath || "",
      sessionMtimeMs: thread.sessionMtimeMs || 0,
      eventCount: thread.eventCount || 0,
      lastUserMessage: thread.lastUserMessage || "",
      lastAssistantMessage: thread.lastAssistantMessage || "",
      liveStatus: activeTask ? "running" : "idle",
      activeTaskId: activeTask?.id || deleteField(),
      activeTaskStatus: activeTask?.status || deleteField(),
      activeTaskUpdatedAt: activeTask?.updatedAt || deleteField(),
      createdAt: thread.createdAt
        ? Timestamp.fromDate(new Date(thread.createdAt))
        : serverTimestamp(),
      sourceUpdatedAt: thread.updatedAt
        ? Timestamp.fromDate(new Date(thread.updatedAt))
        : deleteField(),
      updatedAt: updatedAtValue,
      ...archivedPatch,
      mirrorUpdatedAt: serverTimestamp(),
      syncedAt: serverTimestamp(),
    },
    { merge: true },
  );

  const batch = writeBatch(db);
  for (const event of thread.events || []) {
    const eventRef = doc(db, "codexThreads", thread.id, "events", event.id);
    batch.set(
      eventRef,
      {
        ownerUid: state.user.uid,
        desktopDeviceId: state.desktop.deviceId,
        threadId: thread.id,
        ordinal: event.ordinal,
        type: event.type,
        role: event.role || "",
        phase: event.phase || "",
        title: event.title || "",
        text: event.text || "",
        timestamp: event.timestamp
          ? Timestamp.fromDate(new Date(event.timestamp))
          : serverTimestamp(),
        syncedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }
  await batch.commit();
}

async function syncCodexMirrorSnapshot(snapshot, { force = false } = {}) {
  if (!state.user || !state.desktop || !snapshot) {
    return;
  }

  const threads = Array.isArray(snapshot.threads) ? snapshot.threads : [];
  const processes = Array.isArray(snapshot.processes) ? snapshot.processes : [];
  const status = snapshot.status || {};
  const activeTasks = runningTaskByThreadId();

  for (const thread of threads) {
    const activeTask = activeTasks.get(String(thread.id || "").trim()) || null;
    const version = `${thread.sessionMtimeMs || 0}:${thread.eventCount || 0}:${
      activeTask?.id || ""
    }:${activeTask?.status || ""}`;
    if (!force && state.syncedCodexThreadVersions.get(thread.id) === version) {
      continue;
    }
    await upsertCodexThreadSnapshot(thread, activeTask);
    state.syncedCodexThreadVersions.set(thread.id, version);
  }

  const mirrorPayload = {
    connected: status.connected !== false,
    threadCount: Number(status.threadCount || threads.length || 0),
    processCount: Number(status.processCount || processes.length || 0),
    lastSyncedAt: status.lastSyncedAt || nowIso(),
  };
  const mirrorSignature = JSON.stringify({
    mirror: mirrorPayload,
    processes: processes.map((process) => [
      process.id || "",
      process.pid || 0,
      process.taskId || "",
      process.threadId || "",
      process.runtime || "",
      process.command || "",
    ]),
  });

  state.codexMirror = mirrorPayload;
  state.codexProcesses = processes;
  state.desktop = {
    ...(state.desktop || {}),
    codexMirror: mirrorPayload,
    runningCodexProcesses: processes,
  };

  if (force || state.codexMirrorSignature !== mirrorSignature) {
    state.codexMirrorSignature = mirrorSignature;
    await syncDesktopDoc({
      codexMirror: mirrorPayload,
      runningCodexProcesses: processes,
    });
  }
}

async function syncCodexThreads() {
  if (!state.user || !state.desktop) {
    return;
  }

  const snapshot = await window.desktopApi.getCodexMirrorSnapshot({
    threadLimit: 80,
    eventLimit: 140,
  });
  await syncCodexMirrorSnapshot(snapshot);
}

function unsubscribeAll() {
  state.unsubscribers.forEach((unsubscribe) => unsubscribe());
  state.unsubscribers = [];
  codexThreadEventsUnsubscribe?.();
  codexThreadEventsUnsubscribe = null;
  if (collectionResubscribeTimer) {
    clearTimeout(collectionResubscribeTimer);
    collectionResubscribeTimer = null;
  }
}

function stopDesktopHeartbeat() {
  if (desktopHeartbeatTimer) {
    clearInterval(desktopHeartbeatTimer);
    desktopHeartbeatTimer = null;
  }
}

function scheduleCollectionResubscribe(ownerUid, desktopId) {
  if (collectionResubscribeTimer) {
    clearTimeout(collectionResubscribeTimer);
  }
  collectionResubscribeTimer = setTimeout(() => {
    collectionResubscribeTimer = null;
    if (!state.user || state.user.uid !== ownerUid) {
      return;
    }
    subscribeDesktopCollections(ownerUid, desktopId);
    syncDesktopPresence().catch(console.error);
    syncCodexThreads().catch(console.error);
  }, COLLECTION_RESUBSCRIBE_DELAY_MS);
}

function startDesktopHeartbeat() {
  stopDesktopHeartbeat();
  syncDesktopPresence().catch(console.error);
  desktopHeartbeatTimer = setInterval(() => {
    syncDesktopPresence().catch(console.error);
  }, DESKTOP_HEARTBEAT_INTERVAL_MS);
}

function stopEmulatorTargetSync() {
  if (emulatorSyncTimer) {
    clearInterval(emulatorSyncTimer);
    emulatorSyncTimer = null;
  }
}

function startEmulatorTargetSync() {
  stopEmulatorTargetSync();
  refreshEmulatorTargets().catch(console.error);
  emulatorSyncTimer = setInterval(() => {
    if (isAnyTextEditorActive()) {
      return;
    }
    refreshEmulatorTargets().catch(console.error);
  }, 10000);
}

function startCodexThreadSync() {
  stopCodexThreadSync();
  syncCodexThreads().catch(console.error);
  codexThreadSyncTimer = setInterval(() => {
    if (isAnyTextEditorActive()) {
      return;
    }
    syncCodexThreads().catch(console.error);
  }, 3000);
}

function subscribeDesktopCollections(ownerUid, desktopId) {
  unsubscribeAll();

  const desktopRef = doc(db, "desktopDevices", desktopId);
  state.unsubscribers.push(
    onSnapshot(
      desktopRef,
      (snapshot) => {
        state.desktopDoc = snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
        state.desktopLiveStream = state.desktopDoc?.desktopLiveStream || state.desktopLiveStream;
        state.codexMirror = state.desktopDoc?.codexMirror || state.codexMirror;
        state.codexProcesses = state.desktopDoc?.runningCodexProcesses || state.codexProcesses;
        state.emulatorTargets = state.desktopDoc?.emulatorTargets || [];
        state.installedApplications = state.desktopDoc?.installedApplications || state.installedApplications;
        state.agentRuntimes = state.desktopDoc?.agentRuntimes || state.agentRuntimes;
        state.desktop = {
          ...(state.desktop || {}),
          preferredAiApplicationId:
            state.desktopDoc?.preferredAiApplicationId ||
            state.desktop?.preferredAiApplicationId ||
            "",
          preferredAgentRuntimeId:
            state.desktopDoc?.preferredAgentRuntimeId ||
            state.desktop?.preferredAgentRuntimeId ||
            DEFAULT_TASK_RUNTIME_ID,
        };
        state.desktopPromptAgentRuntimeId = normalizeTaskExecutionRuntime({
          requestedAgentRuntimeId:
            state.desktopPromptAgentRuntimeId ||
            state.desktop?.preferredAgentRuntimeId ||
            DEFAULT_TASK_RUNTIME_ID,
          preferredAgentRuntimeId:
            state.desktop?.preferredAgentRuntimeId || DEFAULT_TASK_RUNTIME_ID,
          runtimes: state.agentRuntimes || [],
          defaultAgentRuntimeId: DEFAULT_TASK_RUNTIME_ID,
          forcedRuntimeId:
            state.desktopContinueSessionId && state.desktopContinueSessionRuntimeId
              ? state.desktopContinueSessionRuntimeId
              : "",
        });
        const docOwnerUid = state.desktopDoc?.ownerUid || "";
        const isOwnedByUser = !docOwnerUid || docOwnerUid === ownerUid;
        const appearsOffline =
          snapshot.exists() &&
          state.desktopDoc?.status !== "online" &&
          state.desktopDoc?.online !== true;
        if (!isOwnedByUser || appearsOffline || !snapshot.exists()) {
          syncDesktopDoc().catch(console.error);
        }
        render();
      },
      (error) => {
        console.error("DeskPilot desktop presence subscription dropped", error);
        scheduleCollectionResubscribe(ownerUid, desktopId);
      },
    ),
  );

  const mobilesQuery = query(
    collection(db, "mobileInstallations"),
    where("ownerUid", "==", ownerUid),
  );

  state.unsubscribers.push(
    onSnapshot(
      mobilesQuery,
      (snapshot) => {
        state.pairedMobiles = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            name: data.name || `Phone ${shortId(docSnap.id)}`,
            platform: data.platform || "mobile",
            lastSeenAt: data.lastSeenAt?.toDate?.()?.toLocaleString?.() || "Unknown",
          };
        });
        render();
      },
      (error) => {
        console.error("DeskPilot mobile-installation subscription dropped", error);
        scheduleCollectionResubscribe(ownerUid, desktopId);
      },
    ),
  );

  const pairingQuery = query(
    collection(db, "pairingSessions"),
    where("ownerUid", "==", ownerUid),
    where("desktopDeviceId", "==", desktopId),
    where("state", "==", "pending"),
    orderBy("createdAt", "desc"),
    limit(1),
  );

  state.unsubscribers.push(
    onSnapshot(
      pairingQuery,
      async (snapshot) => {
        const sessions = [];
        for (const docSnap of snapshot.docs) {
          const data = docSnap.data();
          const url = `https://deskpilot-1fad9.web.app/pair?session=${docSnap.id}&desktop=${desktopId}`;
          sessions.push({
            id: docSnap.id,
            url,
            qrDataUrl: await window.desktopApi.generateQr(url),
            expiresAt: data.expiresAt?.toDate?.()?.toLocaleString?.() || "Soon",
          });
        }
        state.pairingSessions = sessions;
        render();
      },
      (error) => {
        console.error("DeskPilot pairing subscription dropped", error);
        scheduleCollectionResubscribe(ownerUid, desktopId);
      },
    ),
  );

  const tasksQuery = query(
    collection(db, "desktopTasks"),
    where("ownerUid", "==", ownerUid),
    where("desktopDeviceId", "==", desktopId),
    orderBy("updatedAt", "desc"),
    limit(40),
  );

  state.unsubscribers.push(
    onSnapshot(
      tasksQuery,
      async (snapshot) => {
        const previousStatuses = new Map(state.tasks.map((task) => [task.id, task.status]));
        const nextTasks = snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
        state.tasks = nextTasks;
        const attentionTask = nextTasks.find((task) => {
          const previousStatus = previousStatuses.get(task.id);
          const status = String(task.status || "");
          if (!["queued", "waiting_approval"].includes(status)) {
            return false;
          }
          return previousStatus !== status;
        });
        if (attentionTask) {
          state.highlightTaskId = attentionTask.id;
          if (document.visibilityState !== "visible") {
            window.desktopApi.focusWindow().catch(console.error);
          }
        }
        syncCodexThreads().catch(console.error);
        render();
      },
      (error) => {
        console.error("DeskPilot task subscription dropped", error);
        scheduleCollectionResubscribe(ownerUid, desktopId);
      },
    ),
  );

  const queuedTasksQuery = query(
    collection(db, "desktopTasks"),
    where("ownerUid", "==", ownerUid),
    where("desktopDeviceId", "==", desktopId),
    where("status", "==", "queued"),
    limit(80),
  );

  state.unsubscribers.push(
    onSnapshot(
      queuedTasksQuery,
      (snapshot) => {
        for (const docSnap of snapshot.docs) {
          maybeRunTask({ id: docSnap.id, ...docSnap.data() }).catch(console.error);
        }
      },
      (error) => {
        console.error("DeskPilot queued-task subscription dropped", error);
        scheduleCollectionResubscribe(ownerUid, desktopId);
      },
    ),
  );

  const codexThreadsQuery = query(
    collection(db, "codexThreads"),
    where("ownerUid", "==", ownerUid),
    where("desktopDeviceId", "==", desktopId),
    orderBy("updatedAt", "desc"),
    limit(200),
  );

  state.unsubscribers.push(
    onSnapshot(
      codexThreadsQuery,
      (snapshot) => {
        state.codexThreads = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));
        const visibleThreads = state.codexThreads.filter((thread) => !isArchivedThread(thread));
        if (
          visibleThreads.length > 0 &&
          !visibleThreads.some((thread) => thread.id === state.selectedCodexThreadId)
        ) {
          selectCodexThread(visibleThreads[0].id);
        } else {
          render();
        }
      },
      (error) => {
        console.error("DeskPilot Codex-thread subscription dropped", error);
        scheduleCollectionResubscribe(ownerUid, desktopId);
      },
    ),
  );

  const commandsQuery = query(
    collection(db, "desktopCommands"),
    where("ownerUid", "==", ownerUid),
    where("desktopDeviceId", "==", desktopId),
    where("status", "==", "queued"),
  );

  state.unsubscribers.push(
    onSnapshot(
      commandsQuery,
      async (snapshot) => {
        for (const docSnap of snapshot.docs) {
          await handleDesktopCommand({ id: docSnap.id, ...docSnap.data() });
        }
      },
      (error) => {
        console.error("DeskPilot command subscription dropped", error);
        scheduleCollectionResubscribe(ownerUid, desktopId);
      },
    ),
  );

  const socketsQuery = query(
    collection(db, "desktopSockets"),
    where("ownerUid", "==", ownerUid),
  );

  state.unsubscribers.push(
    onSnapshot(socketsQuery, (snapshot) => {
      state.sockets = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
        .filter((socket) => socket.desktopDeviceId === desktopId)
        .sort((a, b) => {
          const aTime = a.updatedAt?.toDate?.()?.getTime?.() || 0;
          const bTime = b.updatedAt?.toDate?.()?.getTime?.() || 0;
          return bTime - aTime;
        });
      render();
    }),
  );

  const emulatorSessionsQuery = query(
    collection(db, "emulatorSessions"),
    where("ownerUid", "==", ownerUid),
    where("desktopDeviceId", "==", desktopId),
  );

  state.unsubscribers.push(
    onSnapshot(emulatorSessionsQuery, (snapshot) => {
      state.emulatorSessions = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
        .sort((a, b) => {
          const aTime = a.updatedAt?.toDate?.()?.getTime?.() || 0;
          const bTime = b.updatedAt?.toDate?.()?.getTime?.() || 0;
          return bTime - aTime;
        });
      render();
    }),
  );

  syncActiveTerminalSessions().catch(console.error);
}

async function upsertDevServerSocket(socket) {
  if (!state.user || !state.desktop) {
    return;
  }

  await setDoc(
    doc(db, "desktopSockets", socket.id),
    {
      ownerUid: state.user.uid,
      desktopDeviceId: state.desktop.deviceId,
      port: socket.port,
      host: socket.host || "127.0.0.1",
      url: socket.url,
      provider: socket.provider || "localtunnel",
      status: socket.status || "active",
      createdAt: socket.createdAt ? Timestamp.fromDate(new Date(socket.createdAt)) : serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

async function markDevServerSocketClosed(socketId, reason = "") {
  await setDoc(
    doc(db, "desktopSockets", socketId),
    {
      status: "closed",
      closeReason: reason,
      closedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

async function upsertDesktopLiveStream(stream) {
  if (!state.user || !state.desktop || !stream?.id) {
    return;
  }

  state.desktopLiveStream = {
    id: stream.id,
    status: stream.status || "active",
    frameWidth: stream.frameWidth || null,
    frameHeight: stream.frameHeight || null,
    frameDataUrl: stream.frameDataUrl || "",
    error: stream.error || "",
    createdAt: stream.createdAt ? Timestamp.fromDate(new Date(stream.createdAt)) : serverTimestamp(),
    updatedAt: stream.updatedAt ? Timestamp.fromDate(new Date(stream.updatedAt)) : serverTimestamp(),
  };

  await syncDesktopDoc({
    desktopLiveStream: state.desktopLiveStream,
  });
  render();
}

async function clearDesktopLiveStream() {
  if (!state.user || !state.desktop) {
    return;
  }

  state.desktopLiveStream = null;
  const deviceRef = doc(db, "desktopDevices", state.desktop.deviceId);
  await setDoc(
    deviceRef,
    {
      desktopLiveStream: deleteField(),
      updatedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
    },
    { merge: true },
  );
  render();
}

async function upsertEmulatorSession(session) {
  if (!state.user || !state.desktop || !session?.id) {
    return;
  }

  await setDoc(
    doc(db, "emulatorSessions", session.id),
    {
      ownerUid: state.user.uid,
      desktopDeviceId: state.desktop.deviceId,
      platform: session.platform,
      targetId: session.targetId,
      targetName: session.targetName,
      status: session.status || "active",
      supportsTouch: session.supportsTouch === true,
      supportsText: session.supportsText === true,
      frameWidth: session.frameWidth || null,
      frameHeight: session.frameHeight || null,
      frameDataUrl: session.frameDataUrl || deleteField(),
      error: session.error || deleteField(),
      closeReason: session.closeReason || deleteField(),
      createdAt: session.createdAt
        ? Timestamp.fromDate(new Date(session.createdAt))
        : serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

async function upsertTerminalSession(session) {
  if (!state.user || !state.desktop || !session?.id) {
    return;
  }

  const payload = {
    ownerUid: state.user.uid,
    desktopDeviceId: state.desktop.deviceId,
    threadId: session.threadId || deleteField(),
    threadTitle: session.threadTitle || deleteField(),
    title: session.title || "Terminal",
    workspacePath: session.workspacePath || "",
    workspaceName: session.workspaceName || "",
    shell: session.shell || deleteField(),
    status: session.status || "active",
    transcript: session.transcript || "",
    preview: session.preview || deleteField(),
    closeReason: session.closeReason || deleteField(),
    createdAt: session.createdAt ? Timestamp.fromDate(new Date(session.createdAt)) : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (typeof session.exitCode === "number") {
    payload.exitCode = session.exitCode;
  } else {
    payload.exitCode = deleteField();
  }

  if (session.closedAt) {
    payload.closedAt = Timestamp.fromDate(new Date(session.closedAt));
  }

  await setDoc(doc(db, "desktopTerminals", session.id), payload, { merge: true });
}

async function markEmulatorSessionStopped(sessionId, reason = "") {
  if (!sessionId) {
    return;
  }

  await setDoc(
    doc(db, "emulatorSessions", sessionId),
    {
      status: "stopped",
      closeReason: reason,
      frameDataUrl: deleteField(),
      closedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

async function refreshEmulatorTargets() {
  if (!state.user || !state.desktop) {
    return;
  }

  const targets = await window.desktopApi.listEmulatorTargets();
  state.emulatorTargets = targets;
  await syncDesktopDoc({
    emulatorTargets: targets,
  });
  render();
}

async function syncActiveEmulatorSessions() {
  if (!state.user || !state.desktop) {
    return [];
  }

  const sessions = await window.desktopApi.listActiveEmulatorSessions();
  for (const session of sessions) {
    await upsertEmulatorSession(session);
  }
  return sessions;
}

async function syncActiveTerminalSessions() {
  if (!state.user || !state.desktop) {
    return [];
  }

  const sessions = await window.desktopApi.listActiveTerminalSessions();
  for (const session of sessions) {
    await upsertTerminalSession(session);
  }
  return sessions;
}

async function refreshInstalledApplications() {
  if (!state.user || !state.desktop) {
    return [];
  }

  const desktop = await window.desktopApi.getLocalState();
  const applications = desktop.installedApplications || [];
  state.desktop = {
    ...state.desktop,
    ...desktop,
  };
  state.installedApplications = applications;
  state.agentRuntimes = desktop.agentRuntimes || [];
  state.desktop = {
    ...state.desktop,
    installedApplications: applications,
    preferredAiApplicationId:
      desktop.preferredAiApplicationId || state.desktop?.preferredAiApplicationId || "",
    preferredAgentRuntimeId:
      desktop.preferredAgentRuntimeId || state.desktop?.preferredAgentRuntimeId || DEFAULT_TASK_RUNTIME_ID,
  };
  state.desktopPromptAgentRuntimeId = normalizeTaskExecutionRuntime({
    requestedAgentRuntimeId:
      state.desktopPromptAgentRuntimeId || state.desktop?.preferredAgentRuntimeId,
    preferredAgentRuntimeId: state.desktop?.preferredAgentRuntimeId || "",
    runtimes: state.agentRuntimes,
    defaultAgentRuntimeId: DEFAULT_TASK_RUNTIME_ID,
  });
  await syncDesktopDoc({
    installedApplications: applications,
    aiCompatibleApplications: getCompatibleAiApplications(),
    agentRuntimes: state.agentRuntimes,
    preferredAiApplicationId: state.desktop?.preferredAiApplicationId || "",
    preferredAgentRuntimeId:
      state.desktop?.preferredAgentRuntimeId || DEFAULT_TASK_RUNTIME_ID,
  });
  render();
  return applications;
}

async function syncActiveDesktopStream() {
  if (!state.user || !state.desktop) {
    return null;
  }

  const stream = await window.desktopApi.getDesktopStreamState();
  if (stream?.id) {
    await upsertDesktopLiveStream(stream);
    return stream;
  }

  await clearDesktopLiveStream();
  return null;
}

function extractDevServerSocketRequest(prompt) {
  const text = String(prompt || "").toLowerCase();
  const looksLikeSocketRequest =
    /(open|expose|share|create|start|forward|tunnel)/.test(text) &&
    /(dev server|localhost|local server|socket|port|tunnel)/.test(text);
  if (!looksLikeSocketRequest) {
    return null;
  }

  const portMatch =
    text.match(/localhost:(\d{2,5})/) ||
    text.match(/127\.0\.0\.1:(\d{2,5})/) ||
    text.match(/port\s*(\d{2,5})/) ||
    text.match(/socket\s*(\d{2,5})/);
  const port = portMatch ? Number.parseInt(portMatch[1], 10) : 3000;
  if (!Number.isInteger(port)) {
    return null;
  }

  return {
    port,
    host: "127.0.0.1",
  };
}

function cleanPromptPathToken(value) {
  return String(value || "")
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/[.,;:!?]+$/g, "");
}

function namedWorkspacePath(name) {
  const normalized = String(name || "").toLowerCase();
  const workspaces = state.desktop?.workspaces || [];
  const match = workspaces.find((workspace) => {
    const workspaceName = String(workspace.name || "").toLowerCase();
    const workspaceId = String(workspace.id || "").toLowerCase();
    return workspaceName === normalized || workspaceId === normalized;
  });
  return match?.path || "";
}

function extractRevealPathRequest(prompt) {
  const text = String(prompt || "");
  const lower = text.toLowerCase();
  const mentionsOpen =
    /\b(open|show|reveal|launch)\b/.test(lower) &&
    /\b(finder|explorer|folder|directory|desktop|documents|downloads|home)\b/.test(lower);
  const explicitPathMatch =
    text.match(/\bopen\s+((?:~\/|\/)[^\s`"'<>]+)/i) ||
    text.match(/\breveal\s+((?:~\/|\/)[^\s`"'<>]+)/i) ||
    text.match(/\bshow\s+((?:~\/|\/)[^\s`"'<>]+)/i);

  if (!mentionsOpen && !explicitPathMatch) {
    return null;
  }

  if (explicitPathMatch?.[1]) {
    return {
      path: cleanPromptPathToken(explicitPathMatch[1]),
      label: cleanPromptPathToken(explicitPathMatch[1]),
    };
  }

  if (/\bdesktop\b/.test(lower)) {
    const workspacePath = namedWorkspacePath("desktop");
    if (workspacePath) {
      return { path: workspacePath, label: "Desktop" };
    }
    return { path: "~/Desktop", label: "Desktop" };
  }

  if (/\bdocuments\b/.test(lower)) {
    const workspacePath = namedWorkspacePath("documents");
    if (workspacePath) {
      return { path: workspacePath, label: "Documents" };
    }
    return { path: "~/Documents", label: "Documents" };
  }

  if (/\bdownloads\b/.test(lower)) {
    const workspacePath = namedWorkspacePath("downloads");
    if (workspacePath) {
      return { path: workspacePath, label: "Downloads" };
    }
    return { path: "~/Downloads", label: "Downloads" };
  }

  if (/\bhome\b/.test(lower) || /\bfinder\b/.test(lower) || /\bexplorer\b/.test(lower)) {
    const workspacePath = namedWorkspacePath("home");
    if (workspacePath) {
      return { path: workspacePath, label: "Home" };
    }
    return { path: "~", label: "Home" };
  }

  return null;
}

function extractApplicationLaunchRequest(prompt) {
  const text = String(prompt || "");
  const lower = text.toLowerCase();
  const mentionsLaunch = /\b(open|launch|start|run)\b/.test(lower);
  const mentionsExcludedTarget =
    /\b(finder|explorer|folder|directory|desktop|documents|downloads|dev server|localhost|socket|port|thread|codex)\b/.test(
      lower,
    );
  if (!mentionsLaunch || mentionsExcludedTarget) {
    return null;
  }

  const applications = [...(state.installedApplications || [])].sort(
    (a, b) => {
      const aNeedle = compatibleApplicationNeedle(a);
      const bNeedle = compatibleApplicationNeedle(b);
      return bNeedle.length - aNeedle.length;
    },
  );
  const match = applications.find((appEntry) => {
    const aliases = [
      appEntry.integrationDisplayName,
      appEntry.name,
      ...(Array.isArray(appEntry.promptAliases) ? appEntry.promptAliases : []),
    ]
      .map((entry) => String(entry || "").trim().toLowerCase())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);

    return aliases.some((alias) => lower.includes(alias));
  });
  if (!match) {
    return null;
  }

  return {
    applicationId: match.integrationId || match.id || "",
    appName: match.name,
    appPath: match.path || "",
    workspacePathWanted:
      Boolean(match.supportsWorkspaceOpen) &&
      /\b(workspace|repo|repository|project|codebase|here|this repo|this project|this workspace)\b/.test(
        lower,
      ),
  };
}

async function createDesktopTask({
  prompt,
  workspaceId,
  sandboxMode,
  agentRuntimeId = "",
  resumeSessionId = "",
  resumeSessionRuntimeId = "",
  resumeThreadId = "",
  replyToTaskId = "",
  replyToPrompt = "",
  mobileInstallationId = null,
}) {
  if (!state.user || !state.desktop) {
    throw new Error("Sign in on this desktop first.");
  }

  const trimmedPrompt = String(prompt || "").trim();
  if (!trimmedPrompt) {
    throw new Error("Write a prompt first.");
  }

  const workspaces = state.desktop.workspaces || [];
  const requestedResumeSessionId = String(
    resumeSessionId || resumeThreadId || "",
  ).trim();
  let requestedResumeSessionRuntimeId = normalizeAgentRuntimeId(
    resumeSessionRuntimeId ||
      (requestedResumeSessionId && resumeThreadId ? DEFAULT_TASK_RUNTIME_ID : ""),
    "",
  );
  let workspace =
    workspaces.find((entry) => entry.id === workspaceId) ||
    workspaces[0];
  if (
    (!workspace?.path || !workspaceId) &&
    requestedResumeSessionId &&
    requestedResumeSessionRuntimeId === DEFAULT_TASK_RUNTIME_ID
  ) {
    const thread = state.codexThreads.find(
      (entry) => entry.id === requestedResumeSessionId,
    );
    if (thread?.cwd) {
      workspace = {
        id: workspaceId || `thread-${requestedResumeSessionId}`,
        name: thread.title || "Codex thread path",
        path: thread.cwd,
      };
    }
  }
  if (!workspace?.path) {
    throw new Error("Choose a workspace first.");
  }

  let effectivePrompt = trimmedPrompt;
  const parentTask =
    state.tasks.find((entry) => entry.id === replyToTaskId) || null;
  const requestedAgentRuntimeId = normalizeTaskExecutionRuntime({
    requestedAgentRuntimeId:
      agentRuntimeId || state.desktopPromptAgentRuntimeId || DEFAULT_TASK_RUNTIME_ID,
    preferredAgentRuntimeId: getPreferredAgentRuntimeId(),
    runtimes: state.agentRuntimes || [],
    defaultAgentRuntimeId: DEFAULT_TASK_RUNTIME_ID,
  });
  const effectiveAgentRuntimeId = resolveContinuationRuntime({
    requestedAgentRuntimeId,
    preferredAgentRuntimeId: getPreferredAgentRuntimeId(),
    runtimes: state.agentRuntimes || [],
    resumeSessionId: requestedResumeSessionId,
    resumeSessionRuntimeId: requestedResumeSessionRuntimeId,
    replyToTask: parentTask,
    defaultAgentRuntimeId: DEFAULT_TASK_RUNTIME_ID,
  });
  let effectiveResumeSessionId = requestedResumeSessionId;
  if (!requestedResumeSessionRuntimeId && effectiveResumeSessionId) {
    requestedResumeSessionRuntimeId = effectiveAgentRuntimeId;
  }
  let effectiveResumeSessionRuntimeId =
    requestedResumeSessionRuntimeId || "";
  if (
    shouldForkFullAccessThread(
      sandboxMode,
      effectiveResumeSessionId,
      effectiveResumeSessionRuntimeId || effectiveAgentRuntimeId,
    )
  ) {
    const thread = state.codexThreads.find((entry) => entry.id === effectiveResumeSessionId);
    const continuationContext = threadContinuationContext(thread, replyToPrompt);
    if (continuationContext) {
      effectivePrompt = `${continuationContext}${trimmedPrompt}`;
    }
    effectiveResumeSessionId = "";
    effectiveResumeSessionRuntimeId = "";
  }

  const taskPayload = {
    ownerUid: state.user.uid,
    desktopDeviceId: state.desktop.deviceId,
    mobileInstallationId,
    prompt: effectivePrompt,
    agentRuntimeId: effectiveAgentRuntimeId,
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    workspacePath: workspace.path,
    sandboxMode: sandboxMode || "workspace-write",
    status: "queued",
    logs: [],
    events: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (effectiveResumeSessionId) {
    taskPayload.resumeSessionId = effectiveResumeSessionId;
    taskPayload.resumeSessionRuntimeId =
      effectiveResumeSessionRuntimeId || effectiveAgentRuntimeId;
    if (
      normalizeAgentRuntimeId(
        effectiveResumeSessionRuntimeId || effectiveAgentRuntimeId,
      ) === DEFAULT_TASK_RUNTIME_ID
    ) {
      taskPayload.resumeThreadId = effectiveResumeSessionId;
    }
  }
  if (replyToTaskId) {
    taskPayload.continuedFromTaskId = replyToTaskId;
  }
  if (replyToPrompt) {
    taskPayload.replyToPrompt = replyToPrompt;
  }

  await addDoc(collection(db, "desktopTasks"), taskPayload);
}

async function sendThreadReply(threadId) {
  const thread = state.codexThreads.find((entry) => entry.id === threadId);
  if (!thread) {
    throw new Error("That Codex thread is no longer available.");
  }

  const prompt = String(state.threadReplyDraft || "").trim();
  if (!prompt) {
    throw new Error("Write a reply first.");
  }

  const workspaces = state.desktop?.workspaces || [];
  const matchingWorkspace = workspaces.find((workspace) => workspace.path === thread.cwd);

  await createDesktopTask({
    prompt,
    workspaceId: matchingWorkspace?.id || "",
    sandboxMode: state.desktopPromptSandbox || "workspace-write",
    agentRuntimeId: DEFAULT_TASK_RUNTIME_ID,
    resumeSessionId: thread.id,
    resumeSessionRuntimeId: DEFAULT_TASK_RUNTIME_ID,
    resumeThreadId: thread.id,
    replyToPrompt: threadReplyTargetText(thread),
  });

  state.threadReplyDraft = "";
}

async function resolveQueuedTaskContinuation(task, taskRef) {
  let resumeSessionId = String(task.resumeSessionId || task.resumeThreadId || "").trim();
  let resumeSessionRuntimeId = normalizeAgentRuntimeId(
    task.resumeSessionRuntimeId ||
      (resumeSessionId && task.resumeThreadId ? DEFAULT_TASK_RUNTIME_ID : "") ||
      task.agentRuntimeId ||
      DEFAULT_TASK_RUNTIME_ID,
    "",
  );
  let workspaceId = String(task.workspaceId || "").trim();
  let workspaceName = String(task.workspaceName || "").trim();
  let workspacePath = String(task.workspacePath || "").trim();
  let replyToPrompt = String(task.replyToPrompt || "").trim();
  let prompt = String(task.prompt || "").trim();
  let agentRuntimeId = normalizeAgentRuntimeId(
    task.agentRuntimeId || DEFAULT_TASK_RUNTIME_ID,
  );
  const parentTaskId = String(task.continuedFromTaskId || "").trim();

  if (!resumeSessionId && parentTaskId) {
    const parentSnapshot = await getDoc(doc(db, "desktopTasks", parentTaskId));
    if (!parentSnapshot.exists()) {
      throw new Error("DeskPilot could not find the task this reply was queued behind.");
    }

    const parentTask = parentSnapshot.data() || {};
    const parentSessionId = taskSessionId(parentTask);
    const parentRuntimeId = taskSessionRuntimeId(parentTask);

    if (!workspacePath) {
      workspacePath = String(parentTask.workspacePath || "").trim();
    }
    if (!workspaceId) {
      workspaceId = String(parentTask.workspaceId || "").trim();
    }
    if (!workspaceName) {
      workspaceName = String(parentTask.workspaceName || "").trim();
    }
    if (!replyToPrompt) {
      replyToPrompt =
        String(parentTask.finalMessage || "").trim() ||
        String(parentTask.replyToPrompt || "").trim() ||
        String(parentTask.prompt || "").trim();
    }

    if (parentSessionId && supportsSessionResume(parentRuntimeId)) {
      resumeSessionId = parentSessionId;
      resumeSessionRuntimeId = parentRuntimeId;
      agentRuntimeId = parentRuntimeId;
    } else if (taskCountsAsRunning(parentTask) && supportsSessionResume(parentRuntimeId)) {
      const queueReason = `Waiting for task ${shortId(parentTaskId)} to publish its resumable ${parentRuntimeId} session.`;
      if (
        String(task.queueReason || "") !== queueReason ||
        String(task.waitingOnTaskId || "") !== parentTaskId
      ) {
        await updateDoc(taskRef, {
          queueReason,
          waitingOnTaskId: parentTaskId,
          updatedAt: serverTimestamp(),
        });
      }
      return { ready: false };
    } else {
      throw new Error(
        "DeskPilot could not attach this queued reply because the earlier run never produced a resumable session.",
      );
    }
  }

  if (
    shouldForkFullAccessThread(
      task.sandboxMode,
      resumeSessionId,
      resumeSessionRuntimeId || agentRuntimeId,
    )
  ) {
    const thread = state.codexThreads.find((entry) => entry.id === resumeSessionId);
    const continuationContext = threadContinuationContext(thread, replyToPrompt);
    if (continuationContext && !prompt.startsWith(continuationContext)) {
      prompt = `${continuationContext}${prompt}`;
    }
    resumeSessionId = "";
    resumeSessionRuntimeId = "";
  }

  const patch = {};
  if (prompt && prompt !== String(task.prompt || "").trim()) {
    patch.prompt = prompt;
  }
  if (
    resumeSessionId &&
    resumeSessionId !== String(task.resumeSessionId || task.resumeThreadId || "").trim()
  ) {
    patch.resumeSessionId = resumeSessionId;
  } else if (!resumeSessionId && String(task.resumeSessionId || "").trim()) {
    patch.resumeSessionId = deleteField();
  }
  if (
    resumeSessionRuntimeId &&
    resumeSessionRuntimeId !== String(task.resumeSessionRuntimeId || "").trim()
  ) {
    patch.resumeSessionRuntimeId = resumeSessionRuntimeId;
  } else if (!resumeSessionRuntimeId && String(task.resumeSessionRuntimeId || "").trim()) {
    patch.resumeSessionRuntimeId = deleteField();
  }
  if (
    resumeSessionId &&
    normalizeAgentRuntimeId(resumeSessionRuntimeId || agentRuntimeId) ===
      DEFAULT_TASK_RUNTIME_ID &&
    resumeSessionId !== String(task.resumeThreadId || "").trim()
  ) {
    patch.resumeThreadId = resumeSessionId;
  } else if (
    (!resumeSessionId ||
      normalizeAgentRuntimeId(resumeSessionRuntimeId || agentRuntimeId) !==
        DEFAULT_TASK_RUNTIME_ID) &&
    String(task.resumeThreadId || "").trim()
  ) {
    patch.resumeThreadId = deleteField();
  }
  if (workspaceId && workspaceId !== String(task.workspaceId || "").trim()) {
    patch.workspaceId = workspaceId;
  }
  if (workspaceName && workspaceName !== String(task.workspaceName || "").trim()) {
    patch.workspaceName = workspaceName;
  }
  if (workspacePath && workspacePath !== String(task.workspacePath || "").trim()) {
    patch.workspacePath = workspacePath;
  }
  if (replyToPrompt && replyToPrompt !== String(task.replyToPrompt || "").trim()) {
    patch.replyToPrompt = replyToPrompt;
  }
  if (agentRuntimeId && agentRuntimeId !== String(task.agentRuntimeId || "").trim()) {
    patch.agentRuntimeId = agentRuntimeId;
  }
  if (String(task.queueReason || "").trim()) {
    patch.queueReason = deleteField();
  }
  if (String(task.waitingOnTaskId || "").trim()) {
    patch.waitingOnTaskId = deleteField();
  }
  if (Object.keys(patch).length > 0) {
    patch.updatedAt = serverTimestamp();
    await updateDoc(taskRef, patch);
  }

  return {
    ready: true,
    task: {
      ...task,
      ...(prompt ? { prompt } : {}),
      ...(resumeSessionId ? { resumeSessionId } : {}),
      ...(resumeSessionRuntimeId ? { resumeSessionRuntimeId } : {}),
      resumeThreadId:
        resumeSessionId &&
        normalizeAgentRuntimeId(resumeSessionRuntimeId || agentRuntimeId) ===
          DEFAULT_TASK_RUNTIME_ID
          ? resumeSessionId
          : "",
      ...(agentRuntimeId ? { agentRuntimeId } : {}),
      ...(workspaceId ? { workspaceId } : {}),
      ...(workspaceName ? { workspaceName } : {}),
      ...(workspacePath ? { workspacePath } : {}),
      ...(replyToPrompt ? { replyToPrompt } : {}),
    },
  };
}

async function maybeRunTask(task) {
  if (state.processingTasks.has(task.id)) {
    return;
  }
  state.processingTasks.add(task.id);
  const taskRef = doc(db, "desktopTasks", task.id);

  let preparedTask = task;
  try {
    const resolved = await resolveQueuedTaskContinuation(task, taskRef);
    if (!resolved.ready) {
      state.processingTasks.delete(task.id);
      return;
    }
    preparedTask = resolved.task || task;
  } catch (error) {
    await updateDoc(taskRef, {
      status: "failed",
      error: error.message || "DeskPilot could not prepare this reply.",
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    state.processingTasks.delete(task.id);
    return;
  }

  const assessment = await window.desktopApi.evaluateTask({
    prompt: preparedTask.prompt,
    cwd: preparedTask.workspacePath,
    sandboxMode: preparedTask.sandboxMode,
  });
  if (assessment.blocked) {
    await updateDoc(taskRef, {
      status: "failed",
      error: assessment.reason,
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    state.processingTasks.delete(task.id);
    return;
  }

  if (assessment.needsApproval) {
    await updateDoc(taskRef, {
      status: "waiting_approval",
      approvalReason: assessment.reason,
      updatedAt: serverTimestamp(),
    });
    state.processingTasks.delete(task.id);
    return;
  }

  await startTaskExecution(preparedTask);
}

async function approveTask(taskId) {
  const task = state.tasks.find((entry) => entry.id === taskId);
  if (!task) {
    return;
  }
  await updateDoc(doc(db, "desktopTasks", taskId), {
    approvalReason: deleteField(),
    approvedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await startTaskExecution(task);
}

async function denyTask(taskId) {
  await updateDoc(doc(db, "desktopTasks", taskId), {
    status: "failed",
    error: "Denied locally on the desktop.",
    completedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  state.processingTasks.delete(taskId);
}

async function cancelTaskRecord(taskId, reason = "Cancelled locally on the desktop.") {
  let task = state.tasks.find((entry) => entry.id === taskId) || null;
  if (!task) {
    const snapshot = await getDoc(doc(db, "desktopTasks", taskId));
    if (snapshot.exists()) {
      task = { id: snapshot.id, ...snapshot.data() };
    }
  }

  if (!task) {
    throw new Error("Task not found.");
  }

  if (["completed", "failed", "cancelled"].includes(task.status || "")) {
    return;
  }

  if (task.status === "running") {
    const cancelled = await window.desktopApi.cancelTask(taskId);
    if (cancelled) {
      return;
    }
  }

  await updateDoc(doc(db, "desktopTasks", taskId), {
    status: "cancelled",
    error: reason,
    completedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  state.processingTasks.delete(taskId);
}

function shouldCreateVisibleCodexThread(prompt) {
  const text = String(prompt || "").toLowerCase();
  if (!text.includes("codex")) {
    return false;
  }

  const mentionsThread = text.includes("new thread") || text.includes("thread");
  const mentionsCreate = text.includes("open") || text.includes("create") || text.includes("start");
  return mentionsThread && mentionsCreate;
}

async function startTaskExecution(task) {
  state.processingTasks.add(task.id);
  const taskRef = doc(db, "desktopTasks", task.id);
  await updateDoc(taskRef, {
    status: "running",
    error: deleteField(),
    queueReason: deleteField(),
    waitingOnTaskId: deleteField(),
    updatedAt: serverTimestamp(),
    startedAt: serverTimestamp(),
  });

  try {
    const revealRequest = extractRevealPathRequest(task.prompt);
    if (revealRequest) {
      await window.desktopApi.revealPath(revealRequest.path);
      await updateDoc(taskRef, {
        status: "completed",
        finalMessage: `${revealRequest.label} opened locally on the desktop.`,
        logs: [
          `[${nowIso()}] DeskPilot opened ${revealRequest.path} through the native desktop bridge.`,
        ],
        updatedAt: serverTimestamp(),
        completedAt: serverTimestamp(),
      });
      state.processingTasks.delete(task.id);
      return;
    }

    const appLaunchRequest = extractApplicationLaunchRequest(task.prompt);
    if (appLaunchRequest) {
      const launched = await window.desktopApi.launchApplication({
        ...appLaunchRequest,
        workspacePath:
          appLaunchRequest.workspacePathWanted && task.workspacePath
            ? task.workspacePath
            : "",
      });
      await updateDoc(taskRef, {
        status: "completed",
        finalMessage: launched.openedPath
          ? `${launched.name} opened ${launched.openedPath} locally on the desktop.`
          : `${launched.name} opened locally on the desktop.`,
        logs: [
          launched.openedPath
            ? `[${nowIso()}] DeskPilot opened ${launched.name} with ${launched.openedPath} through the native desktop bridge.`
            : `[${nowIso()}] DeskPilot opened ${launched.name} through the native desktop bridge.`,
        ],
        updatedAt: serverTimestamp(),
        completedAt: serverTimestamp(),
      });
      state.processingTasks.delete(task.id);
      return;
    }

    const socketRequest = extractDevServerSocketRequest(task.prompt);
    if (socketRequest) {
      const socket = await window.desktopApi.openDevServerSocket(socketRequest);
      await upsertDevServerSocket(socket);
      await updateDoc(taskRef, {
        status: "completed",
        finalMessage: `Dev server socket opened for ${socketLabel(socket)}: ${socket.url}`,
        logs: [
          `[${nowIso()}] DeskPilot opened a public dev server socket for ${socketLabel(socket)}.`,
          `[${nowIso()}] ${socket.url}`,
        ],
        updatedAt: serverTimestamp(),
        completedAt: serverTimestamp(),
      });
      state.processingTasks.delete(task.id);
      return;
    }

    if (shouldCreateVisibleCodexThread(task.prompt)) {
      await window.desktopApi.createVisibleCodexThread();
      await updateDoc(taskRef, {
        logs: [
          `[${nowIso()}] DeskPilot opened a visible new thread in the Codex desktop app.`,
        ],
        updatedAt: serverTimestamp(),
      });
    }

    await window.desktopApi.startTask({
      taskId: task.id,
      prompt: task.prompt,
      cwd: task.workspacePath,
      sandboxMode: task.sandboxMode,
      agentRuntimeId: task.agentRuntimeId || DEFAULT_TASK_RUNTIME_ID,
      resumeSessionId: task.resumeSessionId || task.threadId || "",
      resumeSessionRuntimeId:
        task.resumeSessionRuntimeId || task.sessionRuntimeId || task.agentRuntimeId || "",
      resumeThreadId: task.resumeThreadId || "",
      mediaAttachments: Array.isArray(task.mediaAttachments)
        ? task.mediaAttachments
        : [],
    });
  } catch (error) {
    await updateDoc(taskRef, {
      status: "failed",
      error: error.message || "Failed to start the local task.",
      updatedAt: serverTimestamp(),
      completedAt: serverTimestamp(),
    });
    state.processingTasks.delete(task.id);
  }
}

async function handleDesktopCommand(command) {
  if (state.processingCommands.has(command.id)) {
    return;
  }

  state.processingCommands.add(command.id);
  const commandRef = doc(db, "desktopCommands", command.id);
  let resultMessage = "";

  try {
    if (command.type === "reveal_task_context" || command.type === "open_workspace") {
      if (command.workspacePath) {
        await window.desktopApi.revealPath(command.workspacePath);
      }
      if (command.taskId) {
        state.highlightTaskId = command.taskId;
        state.mode = "tasks";
        render();
      }
      await window.desktopApi.focusWindow();
      resultMessage = "Opened that task on the desktop.";
    } else if (command.type === "start_desktop_stream") {
      const stream = await window.desktopApi.startDesktopStream({
        ownerUid: state.user.uid,
        desktopDeviceId: state.desktop.deviceId,
      });
      await upsertDesktopLiveStream(stream);
      resultMessage = "Started live desktop preview for DeskPilot mobile.";
    } else if (command.type === "refresh_desktop_stream") {
      const stream = await window.desktopApi.refreshDesktopStream();
      if (stream?.id) {
        await upsertDesktopLiveStream(stream);
      }
      resultMessage = "Refreshed the live desktop preview.";
    } else if (command.type === "stop_desktop_stream") {
      await window.desktopApi.stopDesktopStream();
      await clearDesktopLiveStream();
      resultMessage = "Stopped the live desktop preview.";
    } else if (command.type === "launch_application") {
      const launched = await window.desktopApi.launchApplication({
        applicationId: command.applicationId,
        appName: command.appName,
        appPath: command.appPath,
        workspacePath: command.workspacePath,
      });
      resultMessage = launched.openedPath
        ? `${launched.name} opened ${launched.openedPath} locally on the desktop.`
        : `${launched.name} opened locally on the desktop.`;
    } else if (command.type === "open_workspace_in_application") {
      const launched = await window.desktopApi.launchApplication({
        applicationId: command.applicationId,
        appName: command.appName,
        appPath: command.appPath,
        workspacePath: command.workspacePath,
      });
      resultMessage = launched.openedPath
        ? `${launched.name} opened ${launched.openedPath} locally on the desktop.`
        : `${launched.name} opened locally on the desktop.`;
    } else if (command.type === "refresh_installed_applications") {
      const applications = await refreshInstalledApplications();
      resultMessage = `Synced ${applications.length} installed applications from this desktop.`;
    } else if (command.type === "open_dev_server_socket") {
      const socket = await window.desktopApi.openDevServerSocket({
        port: command.port,
        host: command.host,
      });
      await upsertDevServerSocket(socket);
      resultMessage = `Opened a public socket for port ${socket.port}.`;
    } else if (command.type === "close_dev_server_socket") {
      if (!command.socketId) {
        throw new Error("Missing socket id for close command.");
      }
      await window.desktopApi.closeDevServerSocket(command.socketId);
      await markDevServerSocketClosed(command.socketId, "Closed from DeskPilot mobile.");
      resultMessage = "Closed that dev server socket.";
    } else if (command.type === "start_emulator_session") {
      const session = await window.desktopApi.startEmulatorSession({
        ownerUid: state.user.uid,
        desktopDeviceId: state.desktop.deviceId,
        platform: command.platform,
        targetId: command.targetId,
      });
      await upsertEmulatorSession(session);
      resultMessage = `Started ${session.targetName || "emulator"} for remote preview.`;
    } else if (command.type === "stop_emulator_session") {
      if (!command.sessionId) {
        throw new Error("Missing emulator session id.");
      }
      await window.desktopApi.stopEmulatorSession(command.sessionId);
      await markEmulatorSessionStopped(command.sessionId, "Stopped from DeskPilot mobile.");
      resultMessage = "Stopped that emulator session.";
    } else if (command.type === "emulator_control") {
      if (!command.sessionId) {
        throw new Error("Missing emulator session id.");
      }
      await window.desktopApi.sendEmulatorControl({
        sessionId: command.sessionId,
        type: command.controlType,
        x: command.x,
        y: command.y,
        key: command.key,
        text: command.text,
      });
      resultMessage = "Sent that emulator control to the desktop.";
    } else if (command.type === "start_terminal_session") {
      const session = await window.desktopApi.startTerminalSession({
        terminalId: command.terminalId,
        ownerUid: state.user.uid,
        desktopDeviceId: state.desktop.deviceId,
        threadId: command.threadId,
        threadTitle: command.threadTitle,
        title: command.title,
        workspacePath: command.workspacePath,
        workspaceName: command.workspaceName,
      });
      await upsertTerminalSession(session);
      resultMessage = `Opened terminal for ${session.workspaceName || session.title || "that thread"}.`;
    } else if (command.type === "terminal_input") {
      if (!command.terminalId) {
        throw new Error("Missing terminal session id.");
      }
      const session = await window.desktopApi.sendTerminalInput({
        terminalId: command.terminalId,
        input: command.input,
      });
      await upsertTerminalSession(session);
      resultMessage = "Sent terminal input to the desktop.";
    } else if (command.type === "stop_terminal_session") {
      if (!command.terminalId) {
        throw new Error("Missing terminal session id.");
      }
      await window.desktopApi.stopTerminalSession(
        command.terminalId,
        "Stopped from DeskPilot mobile.",
      );
      await setDoc(
        doc(db, "desktopTerminals", command.terminalId),
        {
          status: "stopped",
          closeReason: "Stopped from DeskPilot mobile.",
          closedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      resultMessage = "Stopped that terminal session.";
    } else if (command.type === "refresh_emulator_targets") {
      await refreshEmulatorTargets();
      resultMessage = "Refreshed emulator targets on this desktop.";
    } else if (command.type === "cancel_task") {
      if (!command.taskId) {
        throw new Error("Missing task id for cancel command.");
      }
      await cancelTaskRecord(command.taskId, "Cancelled from DeskPilot mobile.");
    } else {
      throw new Error(`Unsupported desktop command: ${command.type || "unknown"}`);
    }

    await updateDoc(commandRef, {
      status: "completed",
      resultMessage,
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    await updateDoc(commandRef, {
      status: "failed",
      error: error.message || "Failed to process the desktop command.",
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } finally {
    state.processingCommands.delete(command.id);
  }
}

function queueFlush(taskId) {
  if (state.flushTimers.has(taskId)) {
    return;
  }

  state.flushTimers.set(
    taskId,
    setTimeout(() => {
      state.flushTimers.delete(taskId);
      flushTask(taskId).catch(console.error);
    }, 800),
  );
}

async function flushTask(taskId) {
  const buffer = state.taskBuffers.get(taskId);
  if (!buffer) {
    return;
  }

  const update = {
    logs: buffer.logs.slice(-80),
    events: buffer.events.slice(-40),
    updatedAt: serverTimestamp(),
  };

  if (buffer.threadId) {
    update.threadId = buffer.threadId;
  }
  if (buffer.sessionId) {
    update.sessionId = buffer.sessionId;
  }
  if (buffer.sessionRuntimeId) {
    update.sessionRuntimeId = buffer.sessionRuntimeId;
  }
  if (buffer.sessionKind) {
    update.sessionKind = buffer.sessionKind;
  }
  if (typeof buffer.supportsSessionResume === "boolean") {
    update.supportsSessionResume = buffer.supportsSessionResume;
  }
  if (buffer.finalMessage) {
    update.finalMessage = buffer.finalMessage;
  }
  if (buffer.status) {
    update.status = buffer.status;
  }
  if (buffer.error) {
    update.error = buffer.error;
  }
  if (buffer.completedAt) {
    update.completedAt = Timestamp.fromDate(new Date(buffer.completedAt));
  }
  if (typeof buffer.exitCode === "number") {
    update.exitCode = buffer.exitCode;
  }

  await updateDoc(doc(db, "desktopTasks", taskId), update);

  if (["completed", "failed", "cancelled"].includes(buffer.status || "")) {
    state.processingTasks.delete(taskId);
  }
}

window.desktopApi.onTaskEvent((event) => {
  const buffer =
    state.taskBuffers.get(event.taskId) || {
      logs: [],
      events: [],
      threadId: "",
      sessionId: "",
      sessionRuntimeId: "",
      sessionKind: "",
      supportsSessionResume: null,
      finalMessage: "",
      status: "",
      error: "",
      exitCode: null,
      completedAt: "",
    };

  if (event.type === "log") {
    buffer.logs.push(`[${nowIso()}] ${event.line}`);
  } else if (event.type === "event") {
    buffer.events.push(event.event);
  } else if (event.type === "thread") {
    buffer.threadId = event.threadId || "";
    buffer.sessionId = event.threadId || buffer.sessionId || "";
    buffer.sessionRuntimeId =
      buffer.sessionRuntimeId || DEFAULT_TASK_RUNTIME_ID;
    buffer.sessionKind = buffer.sessionKind || "thread";
    if (buffer.supportsSessionResume == null) {
      buffer.supportsSessionResume = true;
    }
    if (buffer.threadId) {
      syncCodexThreads().catch(console.error);
      setTimeout(() => {
        syncCodexThreads().catch(console.error);
      }, 1200);
      setTimeout(() => {
        syncCodexThreads().catch(console.error);
      }, 3200);
    }
  } else if (event.type === "session") {
    buffer.sessionId = event.sessionId || buffer.sessionId || "";
    buffer.sessionRuntimeId =
      event.sessionRuntimeId || buffer.sessionRuntimeId || "";
    buffer.sessionKind = event.sessionKind || buffer.sessionKind || "";
    if (typeof event.supportsSessionResume === "boolean") {
      buffer.supportsSessionResume = event.supportsSessionResume;
    }
  } else if (event.type === "final_message") {
    buffer.finalMessage = event.finalMessage || "";
  } else if (event.type === "status") {
    buffer.status = event.status || "";
    buffer.error = event.error || "";
    buffer.exitCode = event.exitCode;
    buffer.completedAt = event.completedAt || "";
  }

  buffer.logs = buffer.logs.slice(-80);
  buffer.events = buffer.events.slice(-40);
  state.taskBuffers.set(event.taskId, buffer);
  queueFlush(event.taskId);
});

window.desktopApi.onDevSocketEvent((event) => {
  const socket = event?.socket;
  if (!socket?.id) {
    return;
  }

  if (event.type === "opened") {
    upsertDevServerSocket(socket).catch(console.error);
  } else if (event.type === "closed") {
    markDevServerSocketClosed(socket.id, "Closed on desktop.").catch(console.error);
  }
});

window.desktopApi.onEmulatorEvent((event) => {
  const session = event?.session;
  if (!session?.id) {
    return;
  }

  if (event.type === "stopped") {
    markEmulatorSessionStopped(session.id, session.closeReason || "Stopped on desktop.").catch(
      console.error,
    );
    return;
  }

  upsertEmulatorSession(session).catch(console.error);
});

window.desktopApi.onDesktopStreamEvent((event) => {
  const stream = event?.stream;
  if (event?.type === "stopped") {
    clearDesktopLiveStream().catch(console.error);
    return;
  }

  if (!stream?.id) {
    return;
  }

  upsertDesktopLiveStream(stream).catch(console.error);
});

window.desktopApi.onTerminalEvent((event) => {
  const session = event?.session;
  if (!session?.id) {
    return;
  }

  upsertTerminalSession(session).catch(console.error);
});

window.desktopApi.onCodexMirrorEvent((snapshot) => {
  syncCodexMirrorSnapshot(snapshot, { force: true }).catch(console.error);
});

onAuthStateChanged(auth, async (user) => {
  state.user = user;
  state.authSubmitting = false;
  if (user) {
    state.authError = "";
  }
  if (!user) {
    stopDesktopHeartbeat();
    stopEmulatorTargetSync();
    stopCodexThreadSync();
    unsubscribeAll();
    state.desktopDoc = null;
    state.desktopLiveStream = null;
    state.tasks = [];
    state.codexThreads = [];
    state.codexThreadEvents = [];
    state.selectedCodexThreadId = "";
    state.pairedMobiles = [];
    state.pairingSessions = [];
    state.emulatorTargets = [];
    state.emulatorSessions = [];
    state.highlightTaskId = null;
    state.processingTasks.clear();
    state.processingCommands.clear();
    state.syncedCodexThreadVersions = new Map();
    render();
    return;
  }

  try {
    await ensureSignedInUser(user);
    render();
  } catch (error) {
    console.error("DeskPilot desktop bootstrap failed after sign-in", error);
    state.authError =
      error?.message ||
      "DeskPilot signed in, but could not finish setting up the desktop session.";
    try {
      await signOut(auth);
    } catch {
      // Ignore follow-up sign-out failures here.
    }
    render();
  }
});

window.addEventListener("beforeunload", () => {
  stopDesktopHeartbeat();
  markDesktopOffline("Desktop window closed.").catch(() => {});
});

window.addEventListener("focus", () => {
  syncDesktopPresence().catch(console.error);
  syncCodexThreads().catch(console.error);
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    syncCodexThreads().catch(console.error);
  }
});

document.addEventListener("click", (event) => {
  if (state.user) {
    return;
  }

  const target = event.target instanceof Element ? event.target : null;
  if (!target) {
    return;
  }

  if (target.closest("#toggleAuthMode")) {
    event.preventDefault();
    state.authMode = state.authMode === "sign-in" ? "sign-up" : "sign-in";
    state.authError = "";
    render();
    return;
  }

  if (target.closest("#authSubmitButton")) {
    event.preventDefault();
    handleAuthSubmit().catch(console.error);
    return;
  }

  if (target.closest("#authResetButton")) {
    event.preventDefault();
    handleAuthReset().catch(console.error);
  }
});

render();
