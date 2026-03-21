import { createSyncEngine } from "../../../packages/sync-engine/src/index.js";
import {
  createAdminFirestore,
  createFirebaseAdminApp,
  readFirebaseAdminRuntimeEnv
} from "../../../services/signaling/src/firebase.js";
import { createSignalingService } from "../../../services/signaling/src/index.js";
import {
  createMacHostPresenceRuntime,
  createMacLiveSessionRuntime,
  createMacRealtimeTransportRuntime,
  createMacSessionFramePipeline
} from "./index.js";

export function createMacHostRuntimeManager({
  onStateChange = () => {},
  now = () => new Date().toISOString()
} = {}) {
  let activeTarget = null;
  let activeRuntime = null;
  let activePresenceRuntime = null;
  let runtimeStateTimer = null;
  let firestore = null;
  let signalingService = null;
  let publicState = createIdleState();

  return {
    apply,
    getState,
    stop
  };

  function getState() {
    return {
      ...publicState
    };
  }

  async function apply(input = {}) {
    const target = normalizeTarget(input);

    if (!target) {
      await stop({
        reason: "idle"
      });
      return getState();
    }

    if (matchesTarget(activeTarget, target) && activeRuntime) {
      publishState(readRuntimeState());
      return getState();
    }

    await stop({
      reason: "switch"
    });

    activeTarget = target;
    applyRuntimeEnvironment(target.runtimeConfig);
    publishState({
      status: "starting",
      sessionId: target.sessionId,
      message: "DeskPilot is connecting this Mac to the live remote session.",
      detail: "Keep the DeskPilot app open while the first live frames start."
    });

    try {
      const resolvedFirestore = ensureFirestore();
      signalingService = createSignalingService({
        firestore: resolvedFirestore
      });

      const syncEngine = createSyncEngine({
        accountId: target.accountId
      });
      activePresenceRuntime = createMacHostPresenceRuntime({
        syncEngine,
        accountId: target.accountId,
        deviceId: target.deviceId,
        deviceLabel: target.deviceLabel,
        agentVersion: "0.0.0-product",
        persistDevice: async ({ accountId, device }) => {
          await resolvedFirestore
            .collection("accounts")
            .doc(accountId)
            .collection("devices")
            .doc(device.deviceId)
            .set(device);
        },
        now
      });

      await activePresenceRuntime.start();

      const framePipeline = createMacSessionFramePipeline({
        sessionId: target.sessionId,
        checks: target.checks
      });
      const liveSessionRuntime = createMacLiveSessionRuntime({
        signalingService,
        presenceRuntime: activePresenceRuntime,
        authenticatedAccountId: target.accountId,
        accountId: target.accountId,
        deviceId: target.deviceId,
        sessionId: target.sessionId,
        checks: target.checks,
        framePipeline
      });

      activeRuntime = createMacRealtimeTransportRuntime({
        transportOrigin: target.transportOrigin,
        signalingService,
        authenticatedAccountId: target.accountId,
        accountId: target.accountId,
        deviceId: target.deviceId,
        sessionId: target.sessionId,
        checks: target.checks,
        qualityMode: target.qualityMode,
        framePipeline,
        liveSessionRuntime,
        now
      });

      await activeRuntime.reconnect();

      startRuntimeStateLoop();
      publishState(readRuntimeState());
    } catch (error) {
      publishState({
        status: "error",
        sessionId: target.sessionId,
        message: "DeskPilot could not connect this Mac to the live remote session yet.",
        detail: error instanceof Error ? error.message : "The host runtime hit an unexpected startup problem.",
        errorMessage: error instanceof Error ? error.message : String(error || "Unknown runtime error")
      });
    }

    return getState();
  }

  async function stop({
    reason = "stop"
  } = {}) {
    stopRuntimeStateLoop();
    activeTarget = null;

    if (activeRuntime) {
      try {
        await activeRuntime.stop();
      } catch (error) {
        publishState({
          status: "error",
          sessionId: publicState.sessionId,
          message: "DeskPilot could not close the live Mac session cleanly.",
          detail: error instanceof Error ? error.message : "The host runtime hit an unexpected stop problem.",
          errorMessage: error instanceof Error ? error.message : String(error || "Unknown runtime error")
        });
      }
    }

    activeRuntime = null;
    activePresenceRuntime = null;

    if (reason === "idle") {
      publishState(createIdleState());
      return getState();
    }

    publishState({
      status: "idle",
      sessionId: null,
      message: "DeskPilot is ready and waiting for the next live remote session.",
      detail: "This Mac will stay signed in and available in the background."
    });
    return getState();
  }

  function ensureFirestore() {
    if (firestore) {
      return firestore;
    }

    const config = readFirebaseAdminRuntimeEnv();
    const app = createFirebaseAdminApp({
      config,
      appName: "deskpilot-mac-shell-host"
    });

    firestore = createAdminFirestore({
      app,
      config
    });
    return firestore;
  }

  function startRuntimeStateLoop() {
    stopRuntimeStateLoop();
    runtimeStateTimer = setInterval(() => {
      publishState(readRuntimeState());
    }, 1000);
  }

  function stopRuntimeStateLoop() {
    if (!runtimeStateTimer) {
      return;
    }

    clearInterval(runtimeStateTimer);
    runtimeStateTimer = null;
  }

  function readRuntimeState() {
    if (!activeRuntime) {
      return createIdleState();
    }

    const runtimeState = activeRuntime.getState();
    const transportState = runtimeState.transportState || "idle";
    const streamState = runtimeState.streamState?.state || "idle";
    const frameState = runtimeState.streamState?.frameState?.state || "idle";
    const status = deriveRuntimeStatus({
      transportState,
      streamState,
      frameState,
      errorMessage: runtimeState.transportError?.message || null
    });

    return {
      status,
      sessionId: activeTarget?.sessionId || null,
      transportState,
      activeTransport: runtimeState.activeTransport || "websocket",
      controlPath: runtimeState.controlPath || "websocket",
      webrtcState: runtimeState.webrtcState || "idle",
      streamState,
      viewerCount: Number.isFinite(runtimeState.viewerCount) ? runtimeState.viewerCount : 0,
      message: describeRuntimeMessage(status),
      detail: describeRuntimeDetail(runtimeState),
      errorMessage: runtimeState.transportError?.message || null
    };
  }

  function publishState(nextState) {
    publicState = {
      ...createIdleState(),
      ...nextState
    };
    onStateChange(getState());
  }
}

function normalizeTarget(input) {
  if (!input?.accountId || !input?.deviceId || !input?.sessionId || !input?.runtimeConfig?.signalingOrigin) {
    return null;
  }

  return {
    accountId: String(input.accountId),
    deviceId: String(input.deviceId),
    deviceLabel: String(input.deviceLabel || "This Mac"),
    sessionId: String(input.sessionId),
    qualityMode: String(input.qualityMode || "balanced"),
    transportOrigin: String(input.runtimeConfig.signalingOrigin),
    runtimeConfig: {
      projectId: input.runtimeConfig.projectId || null,
      useEmulator: input.runtimeConfig.useEmulator === true,
      firestoreEmulatorHost: input.runtimeConfig.firestoreEmulatorHost || null,
      signalingOrigin: input.runtimeConfig.signalingOrigin || null
    },
    checks: normalizeChecks(input.permissions)
  };
}

function normalizeChecks(permissions = {}) {
  return {
    screen: permissions.screen === true,
    input: permissions.input === true,
    file_browser: permissions.fileBrowser === true
  };
}

function matchesTarget(left, right) {
  if (!left || !right) {
    return false;
  }

  return left.accountId === right.accountId
    && left.deviceId === right.deviceId
    && left.deviceLabel === right.deviceLabel
    && left.sessionId === right.sessionId
    && left.qualityMode === right.qualityMode
    && left.transportOrigin === right.transportOrigin
    && left.checks.screen === right.checks.screen
    && left.checks.input === right.checks.input
    && left.checks.file_browser === right.checks.file_browser;
}

function applyRuntimeEnvironment(runtimeConfig = {}) {
  if (runtimeConfig.projectId) {
    process.env.DESKPILOT_FIREBASE_PROJECT_ID = runtimeConfig.projectId;
  }

  if (runtimeConfig.signalingOrigin) {
    process.env.DESKPILOT_SIGNALING_ORIGIN = runtimeConfig.signalingOrigin;
  }

  if (runtimeConfig.useEmulator) {
    process.env.DESKPILOT_USE_FIREBASE_EMULATOR = "true";
  }

  if (runtimeConfig.firestoreEmulatorHost) {
    process.env.DESKPILOT_FIRESTORE_EMULATOR_HOST = runtimeConfig.firestoreEmulatorHost;
    process.env.FIRESTORE_EMULATOR_HOST = runtimeConfig.firestoreEmulatorHost;
  }
}

function deriveRuntimeStatus({
  transportState,
  streamState,
  frameState,
  errorMessage
}) {
  if (errorMessage) {
    return "error";
  }

  if (transportState === "live" && streamState === "active" && frameState === "ready") {
    return "live";
  }

  if (transportState === "reconnecting" || streamState === "reconnecting" || streamState === "recovering") {
    return "reconnecting";
  }

  if (transportState === "stopped" || streamState === "stopped") {
    return "idle";
  }

  return "starting";
}

function describeRuntimeMessage(status) {
  if (status === "live") {
    return "DeskPilot is sharing this Mac with the live remote session.";
  }

  if (status === "reconnecting") {
    return "DeskPilot is reconnecting this Mac to the live remote session.";
  }

  if (status === "error") {
    return "DeskPilot hit a live-session problem on this Mac.";
  }

  return "DeskPilot is connecting this Mac to the live remote session.";
}

function describeRuntimeDetail(runtimeState) {
  const activeTransport = runtimeState.activeTransport || "websocket";
  const viewerCount = Number.isFinite(runtimeState.viewerCount) ? runtimeState.viewerCount : 0;
  const frameState = runtimeState.streamState?.frameState?.state || "idle";

  if (runtimeState.transportError?.message) {
    return runtimeState.transportError.message;
  }

  if (runtimeState.transportState === "reconnecting") {
    return "The host is keeping the session alive while transport reconnects.";
  }

  if (runtimeState.transportState === "live" && activeTransport === "webrtc") {
    return viewerCount > 0
      ? "Low-latency video is live for the active remote viewer."
      : "Low-latency video is ready as soon as a viewer attaches.";
  }

  if (runtimeState.transportState === "live") {
    if (frameState !== "ready") {
      return "DeskPilot is connected and waiting for the first fresh Mac frame.";
    }

    return "DeskPilot is using the fallback live transport path until WebRTC is ready.";
  }

  return "Keep the DeskPilot app open while the live session attaches.";
}

function createIdleState() {
  return {
    status: "idle",
    sessionId: null,
    transportState: "idle",
    activeTransport: "websocket",
    controlPath: "websocket",
    webrtcState: "idle",
    streamState: "idle",
    viewerCount: 0,
    message: "DeskPilot is ready and waiting for the next live remote session.",
    detail: "This Mac will stay signed in and available in the background.",
    errorMessage: null
  };
}
