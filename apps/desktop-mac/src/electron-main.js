import path from "node:path";
import { fileURLToPath } from "node:url";

import { app, BrowserWindow, ipcMain, Menu, Tray } from "electron";

import {
  createAdminFirestore,
  createFirebaseAdminApp,
  readFirebaseAdminRuntimeEnv
} from "../../../services/signaling/src/firebase.js";
import { createMacHostRuntimeManager } from "./host-runtime-manager.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iconPath = path.resolve(packageRoot, "../web/assets/brand/desktop_256.png");
const deskpilotUserDataPath = path.resolve(app.getPath("appData"), "DeskPilot", "desktop-mac");
let mainWindow = null;
let tray = null;
let quitting = false;
let backgroundPresenceTimer = null;
let backgroundPresenceTarget = null;
let backgroundPresenceFirestore = null;
const hostRuntimeManager = createMacHostRuntimeManager({
  onStateChange(nextState) {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }

    mainWindow.webContents.send("deskpilot-host-runtime-state", nextState);
  }
});

app.setName("DeskPilot for Mac");
app.setPath("userData", deskpilotUserDataPath);

app.whenReady().then(() => {
  mainWindow = createMainWindow();
  tray = createTray();
});

app.on("activate", () => {
  if (mainWindow) {
    mainWindow.show();
    return;
  }

  mainWindow = createMainWindow();
});

app.on("before-quit", () => {
  quitting = true;
  stopBackgroundPresenceLoop();
  void hostRuntimeManager.stop();
});

ipcMain.on("deskpilot-host-runtime-sync", (_event, payload) => {
  void syncBackgroundPresence(payload);
  void hostRuntimeManager.apply(payload);
});

function createMainWindow() {
  const window = new BrowserWindow({
    width: 448,
    height: 768,
    minWidth: 404,
    minHeight: 720,
    title: "DeskPilot for Mac",
    backgroundColor: "#0b1220",
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      backgroundThrottling: false,
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(packageRoot, "src/preload.cjs")
    }
  });

  window.loadFile(path.join(packageRoot, "dist/app.html"));
  window.webContents.on("did-finish-load", () => {
    window.webContents.send("deskpilot-host-runtime-state", hostRuntimeManager.getState());
  });
  window.on("close", (event) => {
    if (quitting) {
      return;
    }

    event.preventDefault();
    window.hide();
  });

  return window;
}

function createTray() {
  const nextTray = new Tray(iconPath);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show DeskPilot",
      click() {
        mainWindow?.show();
      }
    },
    {
      label: "DeskPilot keeps running in the background",
      enabled: false
    },
    {
      type: "separator"
    },
    {
      label: "Quit DeskPilot",
      click() {
        quitting = true;
        app.quit();
      }
    }
  ]);

  nextTray.setToolTip("DeskPilot for Mac");
  nextTray.setContextMenu(contextMenu);
  nextTray.on("click", () => {
    mainWindow?.show();
  });

  return nextTray;
}

async function syncBackgroundPresence(payload = {}) {
  const target = normalizeBackgroundPresenceTarget(payload);

  if (!target) {
    stopBackgroundPresenceLoop();
    return;
  }

  backgroundPresenceTarget = target;
  await persistBackgroundPresence(target);

  if (backgroundPresenceTimer) {
    return;
  }

  backgroundPresenceTimer = setInterval(() => {
    if (!backgroundPresenceTarget) {
      return;
    }

    void persistBackgroundPresence(backgroundPresenceTarget);
  }, 60_000);
}

function stopBackgroundPresenceLoop() {
  if (backgroundPresenceTimer) {
    clearInterval(backgroundPresenceTimer);
    backgroundPresenceTimer = null;
  }

  backgroundPresenceTarget = null;
}

function normalizeBackgroundPresenceTarget(payload = {}) {
  if (!payload?.accountId || !payload?.deviceId) {
    return null;
  }

  applyFirebaseRuntimeEnvironment(payload.runtimeConfig);

  return {
    accountId: String(payload.accountId),
    currentSessionId: payload.sessionId ? String(payload.sessionId) : null,
    deviceId: String(payload.deviceId),
    deviceLabel: String(payload.deviceLabel || "This Mac")
  };
}

async function persistBackgroundPresence(target) {
  let firestore;
  try {
    firestore = ensureBackgroundPresenceFirestore();
  } catch (err) {
    // firebase-admin requires GOOGLE_APPLICATION_CREDENTIALS or Application Default
    // Credentials (run `gcloud auth application-default login` on dev machines).
    // Without credentials, background presence heartbeats are skipped silently.
    console.warn("[DeskPilot] Firebase Admin not available for background presence:", err.message);
    return;
  }
  const deviceRef = firestore
    .collection("accounts")
    .doc(target.accountId)
    .collection("devices")
    .doc(target.deviceId);
  const existingSnapshot = await deviceRef.get();
  const existingDevice = existingSnapshot.exists ? existingSnapshot.data() : null;
  const timestamp = new Date().toISOString();

  await deviceRef.set({
    deviceId: target.deviceId,
    ownerUid: target.accountId,
    platform: "mac",
    label: target.deviceLabel,
    agentVersion: existingDevice?.agentVersion || "0.0.0-product",
    status: "online",
    preferredPromptMode: existingDevice?.preferredPromptMode || "guided",
    currentQueueItemId: existingDevice?.currentQueueItemId || null,
    currentSessionId: target.currentSessionId,
    online: true,
    lastHeartbeatAt: timestamp,
    createdAt: existingDevice?.createdAt || timestamp,
    updatedAt: timestamp
  });
}

function ensureBackgroundPresenceFirestore() {
  if (backgroundPresenceFirestore) {
    return backgroundPresenceFirestore;
  }

  const config = readFirebaseAdminRuntimeEnv();
  const adminApp = createFirebaseAdminApp({
    config,
    appName: "deskpilot-mac-shell-presence"
  });
  backgroundPresenceFirestore = createAdminFirestore({
    app: adminApp,
    config
  });
  return backgroundPresenceFirestore;
}

function applyFirebaseRuntimeEnvironment(runtimeConfig = {}) {
  if (runtimeConfig?.projectId) {
    process.env.DESKPILOT_FIREBASE_PROJECT_ID = runtimeConfig.projectId;
  }

  if (runtimeConfig?.useEmulator === true) {
    process.env.DESKPILOT_USE_FIREBASE_EMULATOR = "true";
  }

  if (runtimeConfig?.firestoreEmulatorHost) {
    process.env.DESKPILOT_FIRESTORE_EMULATOR_HOST = runtimeConfig.firestoreEmulatorHost;
    process.env.FIRESTORE_EMULATOR_HOST = runtimeConfig.firestoreEmulatorHost;
  }
}
