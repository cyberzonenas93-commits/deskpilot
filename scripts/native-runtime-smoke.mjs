import assert from "node:assert/strict";

import {
  applyMacInputEvent,
  createMacHostPresenceRuntime,
  createMacLiveSessionRuntime,
  createMacSessionFramePipeline,
  detectMacCaptureCapability,
  detectMacInputCapability
} from "../apps/desktop-mac/src/index.js";
import {
  applyWindowsInputEvent,
  createWindowsHostPresenceRuntime,
  createWindowsLiveSessionRuntime,
  createWindowsSessionFramePipeline,
  detectWindowsCaptureCapability,
  detectWindowsInputCapability
} from "../apps/desktop-windows/src/index.js";
import { renderBrowserRuntimeView } from "../apps/web/src/browser-runtime.js";
import { createSyncEngine } from "../packages/sync-engine/src/index.js";
import { createSignalingService } from "../services/signaling/src/index.js";

const accountId = "acct-native-smoke-1";
const sessions = new Map();
const signalingService = createSignalingService({
  loadPersistedSession: async ({ accountId, sessionId }) => sessions.get(`${accountId}:${sessionId}`) || null,
  persistSession: async ({ accountId, sessionId, session }) => {
    sessions.set(`${accountId}:${sessionId}`, structuredClone(session));
  }
});

const macPresenceRuntime = createMacHostPresenceRuntime({
  syncEngine: createSyncEngine({ accountId }),
  accountId,
  deviceId: "mac-native-smoke-1",
  deviceLabel: "Front Desk Mac",
  persistDevice: async () => {}
});
const windowsPresenceRuntime = createWindowsHostPresenceRuntime({
  syncEngine: createSyncEngine({ accountId }),
  accountId,
  deviceId: "windows-native-smoke-1",
  deviceLabel: "Back Office PC",
  persistDevice: async () => {}
});

await macPresenceRuntime.start();
await windowsPresenceRuntime.start();

const macCaptureCapability = detectMacCaptureCapability({
  checks: {
    screen: true
  },
  platform: "darwin",
  probeNativeCapture: () => ({
    available: true,
    driver: "screencapture"
  })
});
const macInputCapability = detectMacInputCapability({
  checks: {
    screen: true,
    input: true
  },
  platform: "darwin",
  probeNativeInput: () => ({
    driver: "cliclick",
    pointer: true,
    keyboard: true,
    scroll: true
  })
});
const windowsCaptureCapability = detectWindowsCaptureCapability({
  checks: {
    screen: true
  },
  platform: "win32",
  probeNativeCapture: () => ({
    available: true,
    driver: "powershell"
  })
});
const windowsInputCapability = detectWindowsInputCapability({
  checks: {
    screen: true,
    input: true
  },
  platform: "win32",
  probeNativeInput: () => ({
    driver: "powershell",
    pointer: true,
    keyboard: true,
    scroll: true
  })
});

assert.equal(macCaptureCapability.state, "ready");
assert.equal(macInputCapability.state, "ready");
assert.equal(windowsCaptureCapability.state, "ready");
assert.equal(windowsInputCapability.state, "ready");
assert.equal(
  detectMacCaptureCapability({
    checks: {
      screen: false
    },
    platform: "darwin"
  }).state,
  "blocked"
);
assert.equal(
  detectWindowsCaptureCapability({
    checks: {
      screen: true
    },
    platform: "linux"
  }).state,
  "unavailable"
);

const macRuntime = createMacLiveSessionRuntime({
  signalingService,
  presenceRuntime: macPresenceRuntime,
  authenticatedAccountId: accountId,
  accountId,
  deviceId: "mac-native-smoke-1",
  sessionId: "mac-native-session-1",
  checks: {
    screen: true,
    input: true
  },
  probeNativeCapture: () => ({
    available: true,
    driver: "screencapture"
  }),
  probeNativeInput: () => ({
    driver: "cliclick",
    pointer: true,
    keyboard: true,
    scroll: true
  }),
  framePipeline: createMacSessionFramePipeline({
    sessionId: "mac-native-session-1",
    captureCapability: macCaptureCapability,
    captureFrame: async () => ({
      localPath: "/tmp/mac-native-session-1.jpg",
      contentType: "image/jpeg",
      sizeBytes: 1024,
      width: 1440,
      height: 900,
      source: "native-smoke"
    })
  })
});
const windowsRuntime = createWindowsLiveSessionRuntime({
  signalingService,
  presenceRuntime: windowsPresenceRuntime,
  authenticatedAccountId: accountId,
  accountId,
  deviceId: "windows-native-smoke-1",
  sessionId: "windows-native-session-1",
  checks: {
    screen: true,
    input: true,
    platform: "win32"
  },
  probeNativeCapture: () => ({
    available: true,
    driver: "powershell"
  }),
  probeNativeInput: () => ({
    driver: "powershell",
    pointer: true,
    keyboard: true,
    scroll: true
  }),
  framePipeline: createWindowsSessionFramePipeline({
    sessionId: "windows-native-session-1",
    captureCapability: windowsCaptureCapability,
    captureFrame: () => ({
      localPath: "C:/Temp/windows-native-session-1.png",
      contentType: "image/png",
      sizeBytes: 2048,
      width: 1920,
      height: 1080,
      source: "native-smoke"
    })
  })
});

const macStarted = await macRuntime.start();
const windowsStarted = await windowsRuntime.start();

assert.equal(macStarted.frameState.state, "ready");
assert.equal(macStarted.controlState, "control_ready");
assert.equal(macStarted.qualityLabel, "balanced");
assert.equal(windowsStarted.frameState.state, "ready");
assert.equal(windowsStarted.controlState, "control_ready");
assert.equal(windowsStarted.qualityLabel, "balanced");

const macInputResult = applyMacInputEvent({
  checks: {
    screen: true,
    input: true
  },
  streamState: macStarted,
  inputCapability: macInputCapability,
  applyNativeInput: () => {},
  event: {
    action: "pointer_move",
    x: 48,
    y: 64
  }
});
const windowsInputResult = applyWindowsInputEvent({
  checks: {
    screen: true,
    input: true
  },
  streamState: windowsStarted,
  inputCapability: windowsInputCapability,
  applyNativeInput: () => {},
  event: {
    action: "pointer_move",
    x: 80,
    y: 96
  }
});

assert.equal(macInputResult.ok, true);
assert.equal(windowsInputResult.ok, true);

const macReconnecting = await macRuntime.reconnect();
const windowsReconnecting = await windowsRuntime.reconnect();

assert.equal(macReconnecting.qualityLabel, "recovering");
assert.equal(macReconnecting.controlState, "paused");
assert.equal(windowsReconnecting.qualityLabel, "recovering");
assert.equal(windowsReconnecting.controlState, "paused");

const recentIso = new Date().toISOString();
const browserSnapshot = {
  account: {
    label: "Native smoke account",
    deviceCount: 2,
    activeSessionCount: 2,
    queueDepth: 0
  },
  devices: [
    { deviceId: "mac-native-smoke-1", label: "Front Desk Mac", status: "online", lastHeartbeatAt: recentIso, updatedAt: recentIso },
    { deviceId: "windows-native-smoke-1", label: "Back Office PC", status: "online", lastHeartbeatAt: recentIso, updatedAt: recentIso }
  ],
  sessions: [
    macReconnecting.session,
    windowsStarted.session
  ],
  uploads: [],
  queueItems: []
};
const remoteControlHtml = renderBrowserRuntimeView({
  authState: "signed_in",
  currentPath: "/remote-control/",
  user: {
    displayName: "Native smoke"
  },
  account: browserSnapshot.account,
  syncSnapshot: browserSnapshot
});
const sessionHtml = renderBrowserRuntimeView({
  authState: "signed_in",
  currentPath: "/session/",
  user: {
    displayName: "Native smoke"
  },
  account: browserSnapshot.account,
  syncSnapshot: browserSnapshot
});

assert.match(remoteControlHtml, /Control screen is reconnecting/);
assert.match(remoteControlHtml, /Control is paused while the session reconnects/);
assert.match(sessionHtml, /DeskPilot is reconnecting before full live control returns/);

await macRuntime.stop();
await windowsRuntime.stop();

console.log("native runtime smoke passed.");
