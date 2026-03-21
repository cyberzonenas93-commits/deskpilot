import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
} from "firebase/auth";

import {
  createClientAuth,
  createFirestoreAccountSync,
  createClientFirestore,
  createFirebaseClientApp,
  ensureFirestoreAccountBootstrap,
  readFirebaseRuntimeEnv,
  writeFirestoreAccountProfile
} from "../../../packages/sync-engine/src/index.js";

import { isTerminalSessionStatus } from "../../../packages/shared-types/src/index.js";
import { createSyncEngine } from "../../../packages/sync-engine/src/index.js";
import { createMacDesktopPresenceRuntime } from "./presence-runtime.js";
import {
  createMacPermissionChecklist,
  renderMacDesktopProductShell
} from "./product-shell.js";

const root = globalThis.document?.querySelector("[data-deskpilot-desktop-root]");
const ipcRenderer = globalThis.window?.electronBridge?.ipcRenderer
  || globalThis.window?.require?.("electron")?.ipcRenderer
  || globalThis.require?.("electron")?.ipcRenderer
  || null;
const nodeFs = globalThis.window?.electronBridge?.fs
  || globalThis.window?.require?.("node:fs")
  || globalThis.require?.("node:fs")
  || null;
const nodePath = globalThis.window?.electronBridge?.path
  || globalThis.window?.require?.("node:path")
  || globalThis.require?.("node:path")
  || null;
const nodeOs = globalThis.window?.electronBridge?.os
  || globalThis.window?.require?.("node:os")
  || globalThis.require?.("node:os")
  || null;

const state = {
  account: null,
  auth: null,
  authForm: {
    busyAction: null,
    confirmPassword: "",
    displayName: "",
    email: "",
    mode: "log_in",
    password: ""
  },
  device: null,
  deviceId: createDeviceId(),
  deviceLabel: readStoredValue("deskpilot-mac-device-label") || defaultDeviceLabel(),
  firestore: null,
  hasNamedDevice: readStoredFlag("deskpilot-mac-device-named"),
  hasStartedSetup: readStoredFlag("deskpilot-mac-started-setup"),
  hostRuntimeState: null,
  hostStatus: {
    detail: "DeskPilot will register this Mac after sign-in.",
    kind: "success",
    message: "Sign in to connect this Mac to your DeskPilot account.",
    stateLabel: "Waiting"
  },
  notice: null,
  permissions: readPermissionChecklist(),
  presenceRuntime: null,
  presenceTimer: null,
  runtimeConfig: null,
  stopAccountSync: null,
  syncEngine: null,
  user: null,
  view: "welcome"
};

if (root) {
  root.addEventListener("click", handleClick);
  root.addEventListener("input", handleInput);
  void start();
}

if (ipcRenderer) {
  ipcRenderer.on("deskpilot-host-runtime-state", (_event, runtimeState) => {
    state.hostRuntimeState = runtimeState;
    applyHostRuntimeStatus(runtimeState);
    render();
  });
}

async function start() {
  render();

  const config = readFirebaseRuntimeEnv({
    env: globalThis.window?.electronBridge?.env || globalThis.process?.env || {}
  });
  state.runtimeConfig = config;
  const app = createFirebaseClientApp({
    config,
    appName: "deskpilot-mac-desktop"
  });
  state.firestore = createClientFirestore({
    app,
    config
  });
  state.auth = createClientAuth({
    app,
    config
  });

  onAuthStateChanged(state.auth, async (user) => {
    state.user = user;

    if (!user) {
      clearAccountSync();
      clearPresenceRuntime();
      state.account = null;
      state.device = null;
      state.syncEngine = null;
      state.hostRuntimeState = null;
      state.authForm.mode = "log_in";
      state.view = state.hasStartedSetup ? "auth" : "welcome";
      state.notice = null;
      state.hostStatus = {
        detail: "DeskPilot will register this Mac after sign-in.",
        kind: "success",
        message: "Sign in to connect this Mac to your DeskPilot account.",
        stateLabel: "Waiting"
      };
      syncHostRuntimeBridge();
      render();
      return;
    }

    const displayName = user.displayName || state.authForm.displayName.trim() || "DeskPilot owner";

    await ensureFirestoreAccountBootstrap({
      accountId: user.uid,
      user: {
        email: user.email,
        displayName,
        photoURL: user.photoURL
      },
      firestore: state.firestore
    });
    await persistAccountProfile({
      user,
      displayName
    });
    state.account = {
      accountId: user.uid,
      email: user.email || "",
      displayName,
      label: displayName || "DeskPilot workspace"
    };
    state.syncEngine = createSyncEngine({
      accountId: user.uid
    });
    startAccountSync();

    if (state.hasNamedDevice && String(state.deviceLabel || "").trim()) {
      await startPresenceRuntime();

      if (state.permissions.screen && state.permissions.input) {
        state.view = "ready";
        state.notice = {
          kind: "success",
          title: "DeskPilot is ready on this Mac",
          message: "This Mac is signed in, named, and ready to stay linked in the background.",
          nextStep: "You can leave DeskPilot running and return any time."
        };
      } else {
        state.view = "permissions";
        state.notice = {
          kind: "warning",
          title: "This Mac is connected",
          message: "DeskPilot linked this Mac to your account and is waiting for the last permission steps.",
          nextStep: "Finish screen and control access to unlock the full host experience."
        };
      }
    } else {
      state.view = "onboarding";
      state.notice = {
        kind: "success",
        title: "This Mac is signed in",
        message: "Now choose a clear device name and finish the short setup steps.",
        nextStep: "DeskPilot will register this Mac right after onboarding continues."
      };
    }

    syncHostRuntimeBridge();
    render();
  });
}

async function handleClick(event) {
  const action = event.target.closest("[data-action]")?.dataset.action;

  if (!action) {
    return;
  }

  if (action === "desktop-open-auth") {
    if (!state.auth) {
      return;
    }

    if (state.user) {
      await signOut(state.auth);
      return;
    }

    state.hasStartedSetup = true;
    persistFlag("deskpilot-mac-started-setup", true);
    state.authForm.mode = "log_in";
    state.view = "auth";
    state.notice = null;
    render();
    return;
  }

  if (action === "desktop-open-sign-up") {
    state.authForm.mode = "sign_up";
    state.notice = null;
    render();
    return;
  }

  if (action === "desktop-open-log-in") {
    state.authForm.mode = "log_in";
    state.notice = null;
    render();
    return;
  }

  if (action === "desktop-sign-up") {
    if (!state.auth) {
      return;
    }

    await runAuthAction("sign_up", async () => {
      validateAuthForm({
        requireDisplayName: true,
        requireConfirmPassword: true
      });
      const credential = await createUserWithEmailAndPassword(
        state.auth,
        state.authForm.email.trim(),
        state.authForm.password
      );
      const displayName = state.authForm.displayName.trim();

      if (displayName) {
        await updateProfile(credential.user, {
          displayName
        });
      }

      await persistAccountProfile({
        user: credential.user,
        displayName
      });

      state.account = {
        accountId: credential.user.uid,
        email: credential.user.email || state.authForm.email.trim(),
        displayName,
        label: displayName || "DeskPilot workspace"
      };
      state.hasStartedSetup = true;
      persistFlag("deskpilot-mac-started-setup", true);
    });
    return;
  }

  if (action === "desktop-log-in") {
    if (!state.auth) {
      return;
    }

    await runAuthAction("log_in", async () => {
      validateCredentialFields();
      await signInWithEmailAndPassword(
        state.auth,
        state.authForm.email.trim(),
        state.authForm.password
      );
      state.hasStartedSetup = true;
      persistFlag("deskpilot-mac-started-setup", true);
    });
    return;
  }

  if (action === "desktop-reset-password") {
    if (!state.auth) {
      return;
    }

    await runAuthAction("reset_password", async () => {
      validateEmailField();
      await sendPasswordResetEmail(state.auth, state.authForm.email.trim());
      state.notice = {
        kind: "success",
        title: "Check your inbox",
        message: `DeskPilot sent a reset link to ${state.authForm.email.trim()}.`,
        nextStep: "Open that link, then come back here and log in."
      };
    });
    return;
  }

  if (action === "desktop-save-device-name") {
    const nextLabel = String(state.deviceLabel || "").trim();

    if (!nextLabel) {
      state.notice = {
        kind: "warning",
        title: "Give this Mac a clear name",
        message: "A short device name makes DeskPilot much easier to understand later.",
        nextStep: "Try something like Front Desk Mac or Studio MacBook."
      };
      render();
      return;
    }

    localStorage.setItem("deskpilot-mac-device-label", nextLabel);
    state.hasNamedDevice = true;
    persistFlag("deskpilot-mac-device-named", true);
    await startPresenceRuntime();
    state.view = state.permissions.screen && state.permissions.input ? "ready" : "permissions";
    state.notice = state.permissions.screen && state.permissions.input
      ? {
          kind: "success",
          title: "DeskPilot is ready on this Mac",
          message: "DeskPilot linked this Mac to your account and it is ready to stay available in the background.",
          nextStep: "You can leave DeskPilot running and return later when you need it."
        }
      : {
          kind: "success",
          title: "This Mac is connected",
          message: "DeskPilot linked this Mac to your account and is ready for the last permission steps.",
          nextStep: "Finish the screen and input permissions to unlock the full host experience."
        };
    syncHostRuntimeBridge();
    render();
    return;
  }

  if (action === "desktop-mark-screen-ready") {
    state.permissions.screen = true;
    persistPermissionChecklist();
    syncHostRuntimeBridge();
    render();
    return;
  }

  if (action === "desktop-mark-input-ready") {
    state.permissions.input = true;
    persistPermissionChecklist();
    syncHostRuntimeBridge();
    render();
    return;
  }

  if (action === "desktop-mark-files-ready") {
    state.permissions.fileBrowser = true;
    persistPermissionChecklist();
    syncHostRuntimeBridge();
    render();
    return;
  }

  if (action === "desktop-open-ready") {
    state.view = "ready";
    state.notice = {
      kind: state.permissions.screen && state.permissions.input ? "success" : "warning",
      title: state.permissions.screen && state.permissions.input
        ? "DeskPilot is ready on this Mac"
        : "DeskPilot is ready, with a few limits",
      message: state.permissions.screen && state.permissions.input
        ? "This Mac is linked, named, and ready to stay available in the background."
        : "This Mac is linked and usable, but screen or control access still needs attention for full remote help.",
      nextStep: "You can leave DeskPilot running and return later when you need it."
    };
    render();
    return;
  }

  if (action === "desktop-open-permissions") {
    state.view = "permissions";
    render();
  }
}

function handleInput(event) {
  const inputName = event.target.closest("[data-input]")?.dataset.input;

  if (!inputName) {
    return;
  }

  if (inputName === "auth-display-name") {
    state.authForm.displayName = event.target.value;
  }

  if (inputName === "auth-email") {
    state.authForm.email = event.target.value;
  }

  if (inputName === "auth-password") {
    state.authForm.password = event.target.value;
  }

  if (inputName === "auth-confirm-password") {
    state.authForm.confirmPassword = event.target.value;
  }

  if (inputName === "device-label") {
    state.deviceLabel = event.target.value;
  }
}

async function runAuthAction(actionName, callback) {
  state.authForm.busyAction = actionName;
  state.notice = null;
  render();

  try {
    await callback();
  } catch (error) {
    state.notice = {
      kind: "warning",
      title: "That step needs another try",
      message: simplifyAuthError(error),
      nextStep: "Check the details and try again."
    };
  } finally {
    state.authForm.busyAction = null;
    render();
  }
}

async function startPresenceRuntime() {
  if (!state.user?.uid || !state.syncEngine) {
    return;
  }

  clearPresenceRuntime();
  state.presenceRuntime = createMacDesktopPresenceRuntime({
    syncEngine: state.syncEngine,
    accountId: state.user.uid,
    deviceId: state.deviceId,
    deviceLabel: state.deviceLabel,
    firestore: state.firestore,
    agentVersion: "0.0.0-product"
  });

  const result = await state.presenceRuntime.start();
  state.device = result.device;
  state.hostStatus = {
    detail: "DeskPilot will keep refreshing this Mac in the background.",
    kind: result.status === "registered" || result.status === "refreshed" ? "success" : "warning",
    message: result.result.message,
    stateLabel: result.status
  };
  syncHostRuntimeBridge();
  state.presenceTimer = globalThis.setInterval(async () => {
    if (!state.presenceRuntime) {
      return;
    }

    const activeSessionId = resolveActiveHostRuntimeSessionId();
    const heartbeat = await state.presenceRuntime.heartbeat({
      currentSessionId: activeSessionId
    });
    state.device = heartbeat.device;
    state.hostStatus = {
      detail: "DeskPilot is keeping this Mac visible to your account.",
      kind: "success",
      message: heartbeat.result.message,
      stateLabel: heartbeat.status
    };
    if (activeSessionId && state.device.currentSessionId !== activeSessionId) {
      state.device = {
        ...state.device,
        currentSessionId: activeSessionId
      };
    }
    syncHostRuntimeBridge();
    render();
  }, 60000);
}

function clearPresenceRuntime() {
  if (state.presenceTimer) {
    globalThis.clearInterval(state.presenceTimer);
    state.presenceTimer = null;
  }

  state.presenceRuntime = null;
}

function startAccountSync() {
  clearAccountSync();

  if (!state.user?.uid || !state.firestore || !state.syncEngine) {
    return;
  }

  const accountSync = createFirestoreAccountSync({
    accountId: state.user.uid,
    firestore: state.firestore,
    syncEngine: state.syncEngine
  });
  const unsubscribe = accountSync.subscribe((snapshot) => {
    if (snapshot.account) {
      state.account = snapshot.account;
    }

    const syncedDevice = snapshot.devices.find((entry) => entry.deviceId === state.deviceId) || null;

    if (syncedDevice) {
      state.device = syncedDevice;
    }

    syncHostRuntimeBridge();
    render();
  });
  const stopListening = accountSync.start();
  state.stopAccountSync = () => {
    unsubscribe();
    stopListening();
    accountSync.stop();
  };
}

function clearAccountSync() {
  if (!state.stopAccountSync) {
    return;
  }

  state.stopAccountSync();
  state.stopAccountSync = null;
}

function syncHostRuntimeBridge() {
  if (!ipcRenderer) {
    return;
  }

  const activeSession = pickDesktopRemoteSession({
    syncSnapshot: state.syncEngine?.getSnapshot?.() || null,
    deviceId: state.deviceId
  });
  const desiredSessionId = activeSession?.sessionId || null;

  ipcRenderer.send("deskpilot-host-runtime-sync", {
    runtimeConfig: {
      projectId: state.runtimeConfig?.projectId || null,
      useEmulator: state.runtimeConfig?.useEmulator === true,
      firestoreEmulatorHost: state.runtimeConfig?.firestoreEmulatorHost || null,
      signalingOrigin: state.runtimeConfig?.signalingOrigin || "http://127.0.0.1:8787"
    },
    accountId: state.user?.uid || null,
    deviceId: state.deviceId,
    deviceLabel: state.deviceLabel,
    permissions: state.permissions,
    qualityMode:
      activeSession?.transportProfile?.qualityMode
      || activeSession?.qualityMode
      || "balanced",
    sessionId: desiredSessionId
  });

  if (state.presenceRuntime && state.device?.currentSessionId !== desiredSessionId) {
    void state.presenceRuntime.heartbeat({
      currentSessionId: desiredSessionId
    }).then((heartbeat) => {
      state.device = heartbeat.device;
      render();
    }).catch(() => {
      // The regular heartbeat loop will retry if this sync write fails.
    });
  }
}

function pickDesktopRemoteSession({
  syncSnapshot,
  deviceId
}) {
  if (!syncSnapshot || !deviceId) {
    return null;
  }

  return [...(syncSnapshot.sessions || [])]
    .filter((session) => session
      && session.deviceId === deviceId
      && session.mode === "remote_control"
      && !isTerminalSessionStatus(session.status))
    .sort((left, right) => {
      const leftTime = Date.parse(left.updatedAt || left.lastSignalAt || 0);
      const rightTime = Date.parse(right.updatedAt || right.lastSignalAt || 0);
      return rightTime - leftTime;
    })[0] || null;
}

function applyHostRuntimeStatus(runtimeState) {
  syncPresenceSessionState();

  if (!runtimeState || runtimeState.status === "idle") {
    return;
  }

  if (runtimeState.status === "error") {
    state.hostStatus = {
      kind: "warning",
      message: runtimeState.message || "DeskPilot hit a live-session problem on this Mac.",
      detail: runtimeState.detail || "The live host runtime needs another try.",
      stateLabel: "Needs attention"
    };
    return;
  }

  if (runtimeState.status === "reconnecting") {
    state.hostStatus = {
      kind: "warning",
      message: runtimeState.message || "DeskPilot is reconnecting this Mac to the live remote session.",
      detail: runtimeState.detail || "The host is keeping the session alive while transport reconnects.",
      stateLabel: "Reconnecting"
    };
    return;
  }

  if (runtimeState.status === "live") {
    state.hostStatus = {
      kind: "success",
      message: runtimeState.message || "DeskPilot is sharing this Mac with the live remote session.",
      detail: runtimeState.detail || "Low-latency video is live for the active remote viewer.",
      stateLabel: "Live"
    };
    return;
  }

  state.hostStatus = {
    kind: "success",
    message: runtimeState.message || "DeskPilot is connecting this Mac to the live remote session.",
    detail: runtimeState.detail || "Keep the DeskPilot app open while the first live frames start.",
    stateLabel: "Connecting"
  };
}

function resolveActiveHostRuntimeSessionId() {
  if (!state.hostRuntimeState || state.hostRuntimeState.status === "idle") {
    return null;
  }

  return state.hostRuntimeState.sessionId || null;
}

function syncPresenceSessionState() {
  const activeSessionId = resolveActiveHostRuntimeSessionId();

  if (!state.presenceRuntime || state.device?.currentSessionId === activeSessionId) {
    return;
  }

  void state.presenceRuntime.heartbeat({
    currentSessionId: activeSessionId
  }).then((heartbeat) => {
    state.device = heartbeat.device;
    render();
  }).catch(() => {
    // Presence sync retries quietly through the normal heartbeat loop.
  });
}

function validateAuthForm({
  requireDisplayName = false,
  requireConfirmPassword = false
} = {}) {
  if (requireDisplayName && !String(state.authForm.displayName || "").trim()) {
    throw new Error("Add your name before continuing.");
  }

  validateCredentialFields();

  if (requireConfirmPassword && state.authForm.password !== state.authForm.confirmPassword) {
    throw new Error("Both password fields need to match.");
  }
}

function validateEmailField() {
  if (!String(state.authForm.email || "").trim()) {
    throw new Error("Enter your email before continuing.");
  }
}

function validateCredentialFields() {
  validateEmailField();

  if (!String(state.authForm.password || "").trim()) {
    throw new Error("Enter your password before continuing.");
  }
}

function simplifyAuthError(error) {
  const message = `${error?.code || ""} ${error?.message || error || ""}`.toLowerCase();

  if (message.includes("email-already-in-use")) {
    return "That email already has a DeskPilot account. Try logging in instead.";
  }

  if (message.includes("invalid-credential") || message.includes("wrong-password") || message.includes("user-not-found")) {
    return "That email and password do not match a DeskPilot account yet.";
  }

  if (message.includes("network")) {
    return "DeskPilot could not reach the account service right now. Check the connection and try again.";
  }

  return typeof error?.message === "string" && error.message.trim()
    ? error.message
    : "DeskPilot could not finish that account step yet.";
}

function render() {
  if (!root) {
    return;
  }

  root.innerHTML = renderMacDesktopProductShell({
    view: state.view,
    account: state.account,
    device: state.device,
    deviceLabel: state.deviceLabel,
    authForm: state.authForm,
    permissions: state.permissions,
    hostStatus: state.hostStatus,
    notice: state.notice
  });
}

function createDeviceId() {
  const storedDeviceId = readStoredDeviceId();

  if (storedDeviceId) {
    return storedDeviceId;
  }

  const nextDeviceId = `mac-${createLocalSlug()}`;
  persistStoredDeviceId(nextDeviceId);
  return nextDeviceId;
}

function defaultDeviceLabel() {
  const platformName = String(globalThis.navigator?.platform || "Mac").replace(/[^a-z0-9 ]/gi, " ").trim();
  return platformName ? `My ${platformName}` : "My Mac";
}

function readStoredValue(key) {
  try {
    return globalThis.localStorage?.getItem(key) || null;
  } catch {
    return null;
  }
}

function persistValue(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // local persistence is optional in this thin shell
  }
}

function readStoredFlag(key) {
  return readStoredValue(key) === "1";
}

function persistFlag(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value ? "1" : "0");
  } catch {
    // local persistence is optional in this thin shell
  }
}

function readPermissionChecklist() {
  try {
    const raw = globalThis.localStorage?.getItem("deskpilot-mac-permissions");
    if (!raw) {
      return createMacPermissionChecklist();
    }

    const parsed = JSON.parse(raw);
    return createMacPermissionChecklist({
      screen: parsed.screen === true,
      input: parsed.input === true,
      fileBrowser: parsed.fileBrowser === true
    });
  } catch {
    return createMacPermissionChecklist();
  }
}

function persistPermissionChecklist() {
  try {
    globalThis.localStorage?.setItem("deskpilot-mac-permissions", JSON.stringify(state.permissions));
  } catch {
    // local persistence is optional in this thin shell
  }
}

async function persistAccountProfile({
  user,
  displayName
}) {
  if (!user?.uid || !state.firestore) {
    return;
  }

  await writeFirestoreAccountProfile({
    accountId: user.uid,
    email: user.email || "",
    displayName,
    accountLabel: displayName || "DeskPilot workspace",
    firestore: state.firestore
  });
}

function createLocalSlug() {
  const randomValue = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  return String(randomValue).toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function readStoredDeviceId() {
  const filePath = resolveDesktopDeviceIdFilePath();

  if (filePath && nodeFs?.existsSync(filePath)) {
    try {
      const fileValue = nodeFs.readFileSync(filePath, "utf8").trim();

      if (fileValue) {
        persistValue("deskpilot-mac-device-id", fileValue);
        return fileValue;
      }
    } catch {
      // fall through to local storage
    }
  }

  return readStoredValue("deskpilot-mac-device-id");
}

function persistStoredDeviceId(deviceId) {
  persistValue("deskpilot-mac-device-id", deviceId);

  const filePath = resolveDesktopDeviceIdFilePath();

  if (!filePath || !nodeFs) {
    return;
  }

  try {
    nodeFs.mkdirSync(nodePath.dirname(filePath), {
      recursive: true
    });
    nodeFs.writeFileSync(filePath, `${deviceId}\n`, "utf8");
  } catch {
    // file persistence is a best-effort fallback for shell resets
  }
}

function resolveDesktopDeviceIdFilePath() {
  if (!nodePath || !nodeOs?.homedir) {
    return null;
  }

  return nodePath.join(
    nodeOs.homedir(),
    "Library",
    "Application Support",
    "DeskPilot",
    "desktop-mac",
    "runtime",
    "device-id.txt"
  );
}
