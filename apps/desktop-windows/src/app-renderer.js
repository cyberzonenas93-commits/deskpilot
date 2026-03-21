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
  createClientFirestore,
  createFirebaseClientApp,
  ensureFirestoreAccountBootstrap,
  readFirebaseRuntimeEnv,
  writeFirestoreAccountProfile
} from "../../../packages/sync-engine/src/index.js";

import { createSyncEngine } from "../../../packages/sync-engine/src/index.js";
import { createWindowsDesktopPresenceRuntime } from "./presence-runtime.js";
import {
  createWindowsPermissionChecklist,
  renderWindowsDesktopProductShell
} from "./product-shell.js";

const root = globalThis.document?.querySelector("[data-deskpilot-desktop-root]");

const state = {
  account: null,
  auth: null,
  authForm: {
    busyAction: null,
    confirmPassword: "",
    displayName: "",
    email: "",
    password: ""
  },
  device: null,
  deviceId: createDeviceId(),
  deviceLabel: readStoredValue("deskpilot-windows-device-label") || defaultDeviceLabel(),
  firestore: null,
  hasNamedDevice: readStoredFlag("deskpilot-windows-device-named"),
  hasStartedSetup: readStoredFlag("deskpilot-windows-started-setup"),
  hostStatus: {
    detail: "DeskPilot will register this PC after sign-in.",
    kind: "success",
    message: "Sign in to connect this PC to your DeskPilot account.",
    stateLabel: "Waiting"
  },
  notice: null,
  permissions: readPermissionChecklist(),
  presenceRuntime: null,
  presenceTimer: null,
  syncEngine: null,
  user: null,
  view: "welcome"
};

if (root) {
  root.addEventListener("click", handleClick);
  root.addEventListener("input", handleInput);
  void start();
}

async function start() {
  render();

  const config = readFirebaseRuntimeEnv({
    env: globalThis.window?.electronBridge?.env || globalThis.process?.env || {}
  });
  const app = createFirebaseClientApp({
    config,
    appName: "deskpilot-windows-desktop"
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
      clearPresenceRuntime();
      state.account = null;
      state.device = null;
      state.syncEngine = null;
      state.view = state.hasStartedSetup ? "auth" : "welcome";
      state.notice = null;
      state.hostStatus = {
        detail: "DeskPilot will register this PC after sign-in.",
        kind: "success",
        message: "Sign in to connect this PC to your DeskPilot account.",
        stateLabel: "Waiting"
      };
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

    if (state.hasNamedDevice && String(state.deviceLabel || "").trim()) {
      await startPresenceRuntime();

      if (state.permissions.screen && state.permissions.input) {
        state.view = "ready";
        state.notice = {
          kind: "success",
          title: "DeskPilot is ready on this PC",
          message: "This PC is signed in, named, and ready to stay linked in the background.",
          nextStep: "You can leave DeskPilot running and return any time."
        };
      } else {
        state.view = "permissions";
        state.notice = {
          kind: "warning",
          title: "This PC is connected",
          message: "DeskPilot linked this PC to your account and is waiting for the last permission steps.",
          nextStep: "Finish screen and control access to unlock the full host experience."
        };
      }
    } else {
      state.view = "onboarding";
      state.notice = {
        kind: "success",
        title: "This PC is signed in",
        message: "Now choose a clear device name and finish the short setup steps.",
        nextStep: "DeskPilot will register this PC right after onboarding continues."
      };
    }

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
    persistFlag("deskpilot-windows-started-setup", true);
    state.view = "auth";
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
      persistFlag("deskpilot-windows-started-setup", true);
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
      persistFlag("deskpilot-windows-started-setup", true);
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
        title: "Give this PC a clear name",
        message: "A short device name makes DeskPilot much easier to understand later.",
        nextStep: "Try something like Back Office PC or Support Station."
      };
      render();
      return;
    }

    localStorage.setItem("deskpilot-windows-device-label", nextLabel);
    state.hasNamedDevice = true;
    persistFlag("deskpilot-windows-device-named", true);
    await startPresenceRuntime();
    state.view = state.permissions.screen && state.permissions.input ? "ready" : "permissions";
    state.notice = state.permissions.screen && state.permissions.input
      ? {
          kind: "success",
          title: "DeskPilot is ready on this PC",
          message: "DeskPilot linked this PC to your account and it is ready to stay available in the background.",
          nextStep: "You can leave DeskPilot running and return later when you need it."
        }
      : {
          kind: "success",
          title: "This PC is connected",
          message: "DeskPilot linked this PC to your account and is ready for the last permission steps.",
          nextStep: "Finish the screen and input permissions to unlock the full host experience."
        };
    render();
    return;
  }

  if (action === "desktop-mark-screen-ready") {
    state.permissions.screen = true;
    persistPermissionChecklist();
    render();
    return;
  }

  if (action === "desktop-mark-input-ready") {
    state.permissions.input = true;
    persistPermissionChecklist();
    render();
    return;
  }

  if (action === "desktop-mark-files-ready") {
    state.permissions.fileBrowser = true;
    persistPermissionChecklist();
    render();
    return;
  }

  if (action === "desktop-open-ready") {
    state.view = "ready";
    state.notice = {
      kind: state.permissions.screen && state.permissions.input ? "success" : "warning",
      title: state.permissions.screen && state.permissions.input
        ? "DeskPilot is ready on this PC"
        : "DeskPilot is ready, with a few limits",
      message: state.permissions.screen && state.permissions.input
        ? "This PC is linked, named, and ready to stay available in the background."
        : "This PC is linked and usable, but screen or control access still needs attention for full remote help.",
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
  state.presenceRuntime = createWindowsDesktopPresenceRuntime({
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
    detail: "DeskPilot will keep refreshing this PC in the background.",
    kind: result.status === "registered" || result.status === "refreshed" ? "success" : "warning",
    message: result.result.message,
    stateLabel: result.status
  };
  state.presenceTimer = globalThis.setInterval(async () => {
    if (!state.presenceRuntime) {
      return;
    }

    const heartbeat = await state.presenceRuntime.heartbeat();
    state.device = heartbeat.device;
    state.hostStatus = {
      detail: "DeskPilot is keeping this PC visible to your account.",
      kind: "success",
      message: heartbeat.result.message,
      stateLabel: heartbeat.status
    };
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

  root.innerHTML = renderWindowsDesktopProductShell({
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
  const storedDeviceId = readStoredValue("deskpilot-windows-device-id");

  if (storedDeviceId) {
    return storedDeviceId;
  }

  const nextDeviceId = `windows-${createLocalSlug()}`;
  persistValue("deskpilot-windows-device-id", nextDeviceId);
  return nextDeviceId;
}

function defaultDeviceLabel() {
  const platformName = String(globalThis.navigator?.platform || "PC").replace(/[^a-z0-9 ]/gi, " ").trim();
  return platformName ? `My ${platformName}` : "My PC";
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
    const raw = globalThis.localStorage?.getItem("deskpilot-windows-permissions");
    if (!raw) {
      return createWindowsPermissionChecklist();
    }

    const parsed = JSON.parse(raw);
    return createWindowsPermissionChecklist({
      screen: parsed.screen === true,
      input: parsed.input === true,
      fileBrowser: parsed.fileBrowser === true
    });
  } catch {
    return createWindowsPermissionChecklist();
  }
}

function persistPermissionChecklist() {
  try {
    globalThis.localStorage?.setItem("deskpilot-windows-permissions", JSON.stringify(state.permissions));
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
