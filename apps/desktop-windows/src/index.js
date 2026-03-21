import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WebSocket } from "ws";

import {
  adaptTransportProfile,
  createEnvelope,
  createTransportMessage,
  createTransportUrl,
  normalizeTransportProtocol,
  parseTransportMessage,
  protocolVersion,
  resolveTransportIceServers,
  resolveTransportProfile
} from "../../../packages/protocol/src/index.js";
import {
  applyNodeSenderProfile,
  createNodeIceCandidate,
  createNodePeerConnection,
  createNodeSessionDescription,
  createNodeVideoSource,
  decodeFrameBufferToI420Frame
} from "../../../packages/protocol/src/node-webrtc.js";
import { evaluateFileBrowserPath } from "../../../packages/permissions-engine/src/index.js";
import {
  createPlainEnglishResult,
  isTerminalSessionStatus
} from "../../../packages/shared-types/src/index.js";
import {
  mapSyncFailure,
  upsertFirestoreDevice,
  writeFirestoreUpload
} from "../../../packages/sync-engine/src/index.js";
import { createSignalingService } from "../../../services/signaling/src/index.js";

export function renderWindowsHostShell({
  state = "first_launch",
  account = null,
  device = null
} = {}) {
  switch (state) {
    case "first_launch":
      return renderWindowsShellFrame({
        eyebrow: "DeskPilot Host",
        title: "This Windows PC is ready to become a DeskPilot host",
        intro: "Start by signing this PC into the same DeskPilot account that owns your devices and sessions.",
        status: createPlainEnglishResult({
          kind: "info",
          title: "First launch is ready",
          message: "DeskPilot has opened the Windows host shell and is waiting for account sign-in.",
          nextStep: "Sign in to register this PC and unlock streaming setup."
        }),
        rows: [
          {
            label: "Account",
            value: "Not signed in yet"
          },
          {
            label: "Device",
            value: "Windows host is waiting for registration"
          },
          {
            label: "Ready for next task",
            value: "Registration and streaming can plug into this shell next."
          }
        ],
        footer: `Protocol v${protocolVersion} is loaded for future Windows host setup.`
      });
    case "signed_in":
      return renderWindowsShellFrame({
        eyebrow: "DeskPilot Host",
        title: device?.label || "DeskPilot Windows host",
        intro: "This Windows PC is signed in and ready for the next host setup steps.",
        status: createPlainEnglishResult({
          kind: "success",
          title: "Host shell is signed in",
          message: "DeskPilot knows which account and device this Windows host belongs to.",
          nextStep: "Continue with registration or streaming setup."
        }),
        rows: [
          {
            label: "Account",
            value: account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"
          },
          {
            label: "Device",
            value: `${device?.label || "Windows host"} (${device?.deviceId || "device id pending"})`
          },
          {
            label: "Host status",
            value: device?.status || "ready for setup"
          }
        ],
        footer: `Protocol v${protocolVersion} and owner-scoped Windows host setup are ready.`
      });
    default:
      throw new Error(`Unsupported windows host shell state: ${state}`);
  }
}

export function createWindowsHostBootEnvelope({
  accountId,
  deviceId,
  messageId = "windows-host-boot",
  createdAt = new Date().toISOString()
}) {
  return createEnvelope({
    kind: "command",
    accountId,
    deviceId,
    sessionId: null,
    messageId,
    createdAt,
    payload: {
      commandType: "register_device",
      summary: "Windows host booted and is ready to register with DeskPilot.",
      args: {
        platform: "windows",
        hostState: "shell_ready"
      }
    }
  });
}

export async function registerWindowsHost({
  syncEngine,
  accountId,
  deviceId,
  deviceLabel,
  agentVersion = "0.0.0",
  preferredPromptMode = "guided",
  networkState = "online",
  firestore = null,
  persistDevice = null,
  now = () => new Date().toISOString()
}) {
  const snapshot = syncEngine.getSnapshot();
  const existingDevice = snapshot.devices.find((entry) => entry.deviceId === deviceId) || null;

  if (snapshot.accountId !== accountId || (existingDevice && existingDevice.ownerUid !== accountId)) {
    return {
      status: "duplicate",
      device: existingDevice,
      syncSnapshot: snapshot,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "This Windows host belongs to a different account",
        message: "DeskPilot will not register a Windows host into a different signed-in account.",
        nextStep: "Sign in with the correct DeskPilot account and try again."
      })
    };
  }

  if (networkState !== "online") {
    return {
      status: "retrying",
      device: existingDevice,
      syncSnapshot: syncEngine.noteRetry(
        "DeskPilot will retry Windows host registration when this PC is back online."
      ),
      result: createPlainEnglishResult({
        kind: "info",
        title: "Windows host registration will retry",
        message: "DeskPilot could not reach the account right now, so this PC will retry registration automatically.",
        nextStep: "Keep this Windows PC signed in and online, then check again in a moment."
      })
    };
  }

  const timestamp = now();
  const device = {
    deviceId,
    ownerUid: accountId,
    platform: "windows",
    label: deviceLabel,
    agentVersion,
    status: "online",
    preferredPromptMode,
    currentQueueItemId: existingDevice?.currentQueueItemId || null,
    currentSessionId: existingDevice?.currentSessionId || null,
    online: true,
    lastHeartbeatAt: timestamp,
    createdAt: existingDevice?.createdAt || timestamp,
    updatedAt: timestamp
  };

  try {
    if (persistDevice) {
      await persistDevice({
        accountId,
        device
      });
    } else if (firestore) {
      await upsertFirestoreDevice({
        accountId,
        device,
        firestore
      });
    }
  } catch (error) {
    const result = mapSyncFailure(error);

    return {
      status: resolveWindowsRegistrationFailureStatus(result),
      device,
      syncSnapshot: syncEngine.noteFailure(error),
      result
    };
  }

  const syncSnapshot = syncEngine.upsertLocalDevice(device);
  const wasRefresh = Boolean(existingDevice);

  return {
    status: wasRefresh ? "refreshed" : "registered",
    device,
    syncSnapshot,
    result: createPlainEnglishResult({
      kind: "success",
      title: wasRefresh ? "Windows host registration was refreshed" : "Windows host registration is complete",
      message: wasRefresh
        ? "DeskPilot refreshed this Windows host in the signed-in account device list."
        : "DeskPilot added this Windows host to the signed-in account device list.",
      nextStep: "Continue to streaming setup when you are ready."
    })
  };
}

export async function syncWindowsHostPresence({
  syncEngine,
  accountId,
  deviceId,
  deviceLabel,
  agentVersion = "0.0.0",
  preferredPromptMode = "guided",
  currentQueueItemId = undefined,
  currentSessionId = undefined,
  networkState = "online",
  firestore = null,
  persistDevice = null,
  lifecycle = "heartbeat",
  now = () => new Date().toISOString()
}) {
  const snapshot = syncEngine.getSnapshot();
  const existingDevice = snapshot.devices.find((entry) => entry.deviceId === deviceId) || null;

  if (snapshot.accountId !== accountId || (existingDevice && existingDevice.ownerUid !== accountId)) {
    return {
      status: "duplicate",
      device: existingDevice,
      syncSnapshot: snapshot,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "This Windows host belongs to a different account",
        message: "DeskPilot will not update a host presence record inside a different signed-in account.",
        nextStep: "Sign in with the correct DeskPilot account and try again."
      })
    };
  }

  if (networkState !== "online") {
    return buildWindowsPresenceRetry({
      syncEngine,
      accountId,
      deviceId,
      deviceLabel,
      agentVersion,
      preferredPromptMode,
      existingDevice,
      currentQueueItemId,
      currentSessionId,
      now
    });
  }

  const timestamp = now();
  const device = {
    deviceId,
    ownerUid: accountId,
    platform: "windows",
    label: deviceLabel,
    agentVersion,
    status: "online",
    preferredPromptMode,
    currentQueueItemId: resolvePresenceField(currentQueueItemId, existingDevice?.currentQueueItemId),
    currentSessionId: resolvePresenceField(currentSessionId, existingDevice?.currentSessionId),
    online: true,
    lastHeartbeatAt: timestamp,
    createdAt: existingDevice?.createdAt || timestamp,
    updatedAt: timestamp
  };

  try {
    if (persistDevice) {
      await persistDevice({
        accountId,
        device
      });
    } else if (firestore) {
      await upsertFirestoreDevice({
        accountId,
        device,
        firestore
      });
    }
  } catch (error) {
    const result = mapSyncFailure(error);

    return {
      status: resolveWindowsRegistrationFailureStatus(result),
      device,
      syncSnapshot: syncEngine.noteFailure(error),
      result
    };
  }

  const syncSnapshot = syncEngine.upsertLocalDevice(device);

  return {
    status: resolveWindowsPresenceStatus({
      lifecycle,
      existingDevice
    }),
    device,
    syncSnapshot,
    result: createPlainEnglishResult({
      kind: "success",
      title: resolveWindowsPresenceTitle({
        lifecycle,
        existingDevice
      }),
      message: resolveWindowsPresenceMessage({
        lifecycle,
        existingDevice
      }),
      nextStep: lifecycle === "heartbeat"
        ? "Keep this Windows PC open while DeskPilot keeps the device status fresh for the signed-in account."
        : "Continue to streaming setup when you are ready."
    })
  };
}

export function createWindowsHostPresenceRuntime({
  syncEngine,
  accountId,
  deviceId,
  deviceLabel,
  agentVersion = "0.0.0",
  preferredPromptMode = "guided",
  firestore = null,
  persistDevice = null,
  now = () => new Date().toISOString()
}) {
  let lastPresence = null;

  return {
    getState,
    start,
    heartbeat,
    handleDisconnect,
    applyPersistedDevice
  };

  function getState() {
    return lastPresence;
  }

  async function start() {
    lastPresence = await syncWindowsHostPresence({
      syncEngine,
      accountId,
      deviceId,
      deviceLabel,
      agentVersion,
      preferredPromptMode,
      firestore,
      persistDevice,
      lifecycle: "start",
      now
    });

    return lastPresence;
  }

  async function heartbeat({
    currentQueueItemId = undefined,
    currentSessionId = undefined
  } = {}) {
    lastPresence = await syncWindowsHostPresence({
      syncEngine,
      accountId,
      deviceId,
      deviceLabel,
      agentVersion,
      preferredPromptMode,
      currentQueueItemId:
        currentQueueItemId === undefined
          ? lastPresence?.device?.currentQueueItemId ?? null
          : currentQueueItemId,
      currentSessionId:
        currentSessionId === undefined
          ? lastPresence?.device?.currentSessionId ?? null
          : currentSessionId,
      firestore,
      persistDevice,
      lifecycle: "heartbeat",
      now
    });

    return lastPresence;
  }

  function handleDisconnect({
    currentQueueItemId = undefined,
    currentSessionId = undefined
  } = {}) {
    lastPresence = buildWindowsPresenceRetry({
      syncEngine,
      accountId,
      deviceId,
      deviceLabel,
      agentVersion,
      preferredPromptMode,
      existingDevice: lastPresence?.device || syncEngine.getSnapshot().devices.find((entry) => entry.deviceId === deviceId) || null,
      currentQueueItemId:
        currentQueueItemId === undefined
          ? lastPresence?.device?.currentQueueItemId ?? null
          : currentQueueItemId,
      currentSessionId:
        currentSessionId === undefined
          ? lastPresence?.device?.currentSessionId ?? null
          : currentSessionId,
      now
    });

    return lastPresence;
  }

  function applyPersistedDevice(device) {
    lastPresence = buildWindowsPersistedPresenceState({
      syncEngine,
      device
    });

    return lastPresence;
  }
}

export function renderWindowsHostRegistration({
  account = null,
  registration
}) {
  return renderWindowsShellFrame({
    eyebrow: "DeskPilot Host",
    title: registration?.device?.label || "Windows host registration",
    intro: "This screen keeps Windows host registration simple, signed-in, and account-scoped.",
    status: registration?.result || createPlainEnglishResult({
      kind: "info",
      title: "Registration is waiting to start",
      message: "DeskPilot has not tried to register this Windows host yet.",
      nextStep: "Start registration when the account and device are ready."
    }),
    rows: [
      {
        label: "Account",
        value: account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"
      },
      {
        label: "Device",
        value:
          registration?.device
            ? `${registration.device.label} (${registration.device.deviceId})`
            : "Windows host details are still loading"
      },
      {
        label: "Registration state",
        value: humanizeWindowsRegistrationStatus(registration?.status)
      }
    ],
    footer: "Device records stay owner-scoped so later Windows streaming work stays tied to the correct account."
  });
}

export async function startWindowsScreenStream({
  signalingService = createSignalingService(),
  presenceRuntime = null,
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  checks = {},
  captureCapability = null,
  probeNativeCapture = probeDefaultWindowsCaptureCapability
}) {
  const resolvedCaptureCapability = captureCapability || detectWindowsCaptureCapability({
    checks,
    probeNativeCapture
  });
  const response = await callWindowsPersistedSignal({
    persistedCall: () => signalingService.announcePersistedStream({
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId
    }),
    legacyCall: () => signalingService.announceStream({
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId
    }),
    canPersist: typeof signalingService.announcePersistedStream === "function"
  });
  const presence = presenceRuntime
    ? await presenceRuntime.heartbeat({
        currentSessionId: sessionId
      })
    : null;

  return normalizeWindowsStreamState(
    "active",
    response,
    presence,
    resolvedCaptureCapability
  );
}

export async function stopWindowsScreenStream({
  signalingService = createSignalingService(),
  presenceRuntime = null,
  authenticatedAccountId,
  accountId,
  sessionId,
  checks = {},
  captureCapability = null,
  probeNativeCapture = probeDefaultWindowsCaptureCapability
}) {
  const resolvedCaptureCapability = captureCapability || detectWindowsCaptureCapability({
    checks,
    probeNativeCapture
  });
  const response = await callWindowsPersistedSignal({
    persistedCall: () => signalingService.stopPersistedStream({
      authenticatedAccountId,
      accountId,
      sessionId
    }),
    legacyCall: () => signalingService.stopStream({
      authenticatedAccountId,
      accountId,
      sessionId
    }),
    canPersist: typeof signalingService.stopPersistedStream === "function"
  });
  const presence = presenceRuntime
    ? await presenceRuntime.heartbeat({
        currentSessionId: null
      })
    : null;

  return normalizeWindowsStreamState(
    "stopped",
    response,
    presence,
    resolvedCaptureCapability
  );
}

export async function handleWindowsStreamDisconnect({
  signalingService = createSignalingService(),
  presenceRuntime = null,
  accountId,
  sessionId,
  checks = {},
  captureCapability = null,
  probeNativeCapture = probeDefaultWindowsCaptureCapability
}) {
  const resolvedCaptureCapability = captureCapability || detectWindowsCaptureCapability({
    checks,
    probeNativeCapture
  });
  const response = await callWindowsPersistedSignal({
    persistedCall: () => signalingService.disconnectPersistedStream({
      accountId,
      sessionId
    }),
    legacyCall: () => signalingService.disconnectStream({
      accountId,
      sessionId
    }),
    canPersist: typeof signalingService.disconnectPersistedStream === "function"
  });
  const presence = presenceRuntime
    ? presenceRuntime.handleDisconnect({
        currentSessionId: sessionId
      })
    : null;

  return normalizeWindowsStreamState(
    "reconnecting",
    response,
    presence,
    resolvedCaptureCapability
  );
}

export function createWindowsLiveSessionRuntime({
  signalingService = createSignalingService(),
  presenceRuntime = null,
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  checks = {},
  probeNativeCapture = probeDefaultWindowsCaptureCapability,
  probeNativeInput = probeDefaultWindowsInputCapability,
  framePipeline = null
}) {
  let lastStreamState = null;

  return {
    getState,
    start,
    recover,
    reconnect,
    resume,
    panicDisconnect,
    stop
  };

  function getState() {
    return lastStreamState;
  }

  async function start() {
    const recoveredState = await recoverPersistedWindowsStream({
      signalingService,
      presenceRuntime,
      accountId,
      deviceId,
      sessionId
    });

    if (recoveredState) {
      lastStreamState = await attachWindowsFramePipelineState({
        streamState: recoveredState,
        framePipeline,
        stopReason: "DeskPilot is restoring this Windows session before fresh frames resume."
      });
      lastStreamState = await persistWindowsRuntimeSessionState({
        signalingService,
        accountId,
        sessionId,
        checks,
        probeNativeInput,
        streamState: lastStreamState
      });
      return lastStreamState;
    }

    lastStreamState = await startWindowsScreenStream({
      signalingService,
      presenceRuntime,
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId,
      checks,
      probeNativeCapture
    });
    lastStreamState = await attachWindowsFramePipelineState({
      streamState: lastStreamState,
      framePipeline
    });
    lastStreamState = await persistWindowsRuntimeSessionState({
      signalingService,
      accountId,
      sessionId,
      checks,
      probeNativeInput,
      streamState: lastStreamState
    });

    return lastStreamState;
  }

  async function recover() {
    const recoveredState = await recoverPersistedWindowsStream({
      signalingService,
      presenceRuntime,
      accountId,
      deviceId,
      sessionId
    });

    lastStreamState = await attachWindowsFramePipelineState({
      streamState: recoveredState || createWindowsMissingRecoveryState(),
      framePipeline,
      stopReason: "DeskPilot is waiting to restart Windows frame capture for this session."
    });
    lastStreamState = await persistWindowsRuntimeSessionState({
      signalingService,
      accountId,
      sessionId,
      checks,
      probeNativeInput,
      streamState: lastStreamState
    });
    return lastStreamState;
  }

  async function reconnect() {
    lastStreamState = await handleWindowsStreamDisconnect({
      signalingService,
      presenceRuntime,
      accountId,
      sessionId,
      checks,
      probeNativeCapture
    });
    lastStreamState = await attachWindowsFramePipelineState({
      streamState: lastStreamState,
      framePipeline,
      stopReason: "DeskPilot paused fresh Windows frames while the session reconnects."
    });
    lastStreamState = await persistWindowsRuntimeSessionState({
      signalingService,
      accountId,
      sessionId,
      checks,
      probeNativeInput,
      streamState: lastStreamState
    });

    return lastStreamState;
  }

  async function resume() {
    lastStreamState = await startWindowsScreenStream({
      signalingService,
      presenceRuntime,
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId,
      checks,
      probeNativeCapture
    });
    lastStreamState = await attachWindowsFramePipelineState({
      streamState: lastStreamState,
      framePipeline
    });
    lastStreamState = await persistWindowsRuntimeSessionState({
      signalingService,
      accountId,
      sessionId,
      checks,
      probeNativeInput,
      streamState: lastStreamState
    });

    return lastStreamState;
  }

  async function panicDisconnect() {
    const stoppedState = await stop();

    lastStreamState = {
      ...stoppedState,
      result: createPlainEnglishResult({
        kind: stoppedState.ok ? "warning" : stoppedState.result.kind,
        title: stoppedState.ok ? "Windows host disconnected the session for safety" : stoppedState.result.title,
        message: stoppedState.ok
          ? "DeskPilot closed the Windows session and cleared the live control path so the host can recover safely."
          : stoppedState.result.message,
        nextStep: stoppedState.ok
          ? "Start a fresh Windows session when you are ready."
          : stoppedState.result.nextStep
      })
    };
    lastStreamState = await persistWindowsRuntimeSessionState({
      signalingService,
      accountId,
      sessionId,
      checks,
      probeNativeInput,
      streamState: lastStreamState,
      previewMessage: "DeskPilot closed the Windows session and paused live capture and control so the host can recover safely."
    });

    return lastStreamState;
  }

  async function stop() {
    lastStreamState = await stopWindowsScreenStream({
      signalingService,
      presenceRuntime,
      authenticatedAccountId,
      accountId,
      sessionId,
      checks,
      probeNativeCapture
    });
    lastStreamState = await attachWindowsFramePipelineState({
      streamState: lastStreamState,
      framePipeline,
      stopReason: "DeskPilot stopped the Windows frame pipeline because the session ended."
    });
    lastStreamState = await persistWindowsRuntimeSessionState({
      signalingService,
      accountId,
      sessionId,
      checks,
      probeNativeInput,
      streamState: lastStreamState
    });

    return lastStreamState;
  }
}

export function createWindowsRealtimeTransportRuntime({
  transportOrigin,
  signalingService = createSignalingService(),
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  checks = {},
  qualityMode = "balanced",
  probeNativeCapture = probeDefaultWindowsCaptureCapability,
  probeNativeInput = probeDefaultWindowsInputCapability,
  applyNativeInput = applyDefaultWindowsNativeInputEvent,
  framePipeline = createWindowsSessionFramePipeline({
    sessionId,
    checks,
    probeNativeCapture
  }),
  liveSessionRuntime = createWindowsLiveSessionRuntime({
    signalingService,
    authenticatedAccountId,
    accountId,
    deviceId,
    sessionId,
    checks,
    probeNativeCapture,
    probeNativeInput,
    framePipeline
  }),
  createSocket = (url) => new WebSocket(url),
  createPeerConnection = (configuration) => createNodePeerConnection(configuration),
  createSessionDescription = (description) => createNodeSessionDescription(description),
  createIceCandidate = (candidate) => createNodeIceCandidate(candidate),
  createVideoSource = () => createNodeVideoSource(),
  decodeVideoFrame = ({ fileBuffer, frameState }) => decodeFrameBufferToI420Frame({
    fileBuffer,
    contentType: frameState.lastFrame.contentType
  }),
  iceServers = resolveTransportIceServers({
    env: process.env
  }),
  metricsIntervalMs = 1000,
  readFrameFile = (localPath) => fs.readFileSync(localPath)
}) {
  let socket = null;
  let peerConnection = null;
  let videoSource = null;
  let videoTrack = null;
  let videoSender = null;
  let controlChannel = null;
  let captureTimer = null;
  let metricsTimer = null;
  let webrtcRestartTimer = null;
  let pendingRemoteIceCandidates = [];
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  let closing = false;
  let captureInFlight = false;
  const initialTransportProfile = adaptTransportProfile({
    qualityMode
  });
  let state = {
    transportState: "idle",
    transportError: null,
    transportReconnectDelayMs: 0,
    transportProfile: initialTransportProfile,
    qualityMode: initialTransportProfile.qualityMode,
    activeTransport: "websocket",
    requestedTransport: "webrtc",
    controlPath: "websocket",
    lastInputState: null,
    transportMetrics: null,
    viewerCount: 0,
    webrtcState: "idle",
    streamState: null
  };

  return {
    applyQualityMode,
    getState,
    reconnect,
    start,
    stop
  };

  function getState() {
    return {
      ...state,
      socketState: socket?.readyState === WebSocket.OPEN
        ? "open"
        : socket?.readyState === WebSocket.CONNECTING
          ? "connecting"
          : "closed",
      peerConnectionState: peerConnection?.connectionState || "closed",
      controlChannelState: controlChannel?.readyState || "closed"
    };
  }

  async function start() {
    state.streamState = await liveSessionRuntime.start();

    if (!state.streamState?.ok || state.streamState.state !== "active") {
      return getState();
    }

    try {
      await connect();
    } catch (error) {
      state.transportError = error;
      scheduleReconnect();
    }

    return getState();
  }

  async function reconnect() {
    stopCaptureLoop();
    clearWebRtcRestartTimer();
    cleanupWebRtc();
    state.viewerCount = 0;
    closeSocket();
    state.streamState = await liveSessionRuntime.reconnect();

    if (!state.streamState?.ok || state.streamState.state !== "active") {
      state.streamState = typeof liveSessionRuntime.resume === "function"
        ? await liveSessionRuntime.resume()
        : await liveSessionRuntime.start();
    }

    if (!state.streamState?.ok || state.streamState.state !== "active") {
      state.transportState = "reconnecting";
      return getState();
    }

    try {
      await connect();
    } catch (error) {
      state.transportError = error;
      scheduleReconnect();
    }

    return getState();
  }

  async function stop() {
    closing = true;
    clearReconnectTimer();
    clearWebRtcRestartTimer();
    stopCaptureLoop();
    stopMetricsLoop();
    cleanupWebRtc();
    closeSocket();
    state.streamState = await liveSessionRuntime.stop();
    state.transportState = "stopped";
    state.transportError = null;
    state.activeTransport = "websocket";
    state.controlPath = "websocket";
    state.webrtcState = "stopped";
    closing = false;
    return getState();
  }

  function applyQualityMode(nextQualityMode) {
    state.transportProfile = adaptTransportProfile({
      qualityMode: nextQualityMode,
      metrics: state.transportMetrics
    });
    state.qualityMode = state.transportProfile.qualityMode;
    void applySenderProfile();

    sendLiveControlMessage({
      type: "transport_quality",
      body: {
        sessionId,
        qualityMode: state.qualityMode
      }
    });
    scheduleCaptureLoop();

    return getState();
  }

  async function connect() {
    closing = false;
    clearReconnectTimer();
    closeSocket();
    state.transportState = "connecting";
    state.transportError = null;
    const url = createTransportUrl({
      origin: transportOrigin,
      accountId,
      sessionId,
      role: "host",
      authenticatedAccountId,
      deviceId,
      qualityMode: state.qualityMode
    });

    socket = createSocket(url);
    const activeSocket = socket;

    await new Promise((resolve, reject) => {
      let settled = false;

      activeSocket.on("open", () => {
        if (socket !== activeSocket) {
          return;
        }

        settled = true;
        state.transportState = "live";
        state.transportReconnectDelayMs = 0;
        reconnectAttempts = 0;
        scheduleCaptureLoop();
        resolve();
      });
      activeSocket.on("message", async (buffer) => {
        if (socket !== activeSocket) {
          return;
        }

        await handleTransportMessage(buffer.toString("utf8"));
      });
      activeSocket.on("close", () => {
        if (socket !== activeSocket) {
          return;
        }

        stopCaptureLoop();
        socket = null;
        if (!closing) {
          scheduleReconnect();
        }
      });
      activeSocket.on("error", (error) => {
        if (socket !== activeSocket) {
          return;
        }

        state.transportError = error;
        stopCaptureLoop();

        if (!settled) {
          settled = true;
          reject(error);
          return;
        }

        if (!closing) {
          scheduleReconnect();
        }
      });
    });
  }

  async function handleTransportMessage(rawMessage) {
    const message = parseTransportMessage(rawMessage);

    if (message.type === "transport_quality") {
      applyIncomingQualityMode(message.body?.qualityMode);
      scheduleCaptureLoop();
      return;
    }

    if (message.type === "transport_input") {
      applyIncomingInputEvent(message.body?.event || message.body);
      return;
    }

    if (message.type === "transport_ready" || message.type === "transport_status") {
      state.transportState = message.body?.hostConnected === false ? "reconnecting" : state.transportState;
      state.requestedTransport = normalizeTransportProtocol(message.body?.requestedTransport || state.requestedTransport);
      state.activeTransport = normalizeTransportProtocol(message.body?.activeTransport || state.activeTransport);
      const nextViewerCount = Number.isFinite(message.body?.viewerCount) ? message.body.viewerCount : state.viewerCount;
      const shouldRestartPeer = nextViewerCount > 0
        && state.viewerCount === 0
        && state.requestedTransport === "webrtc"
        && state.activeTransport !== "webrtc"
        && !peerConnection
        && !["connecting", "connected"].includes(state.webrtcState);
      state.viewerCount = nextViewerCount;

      if (shouldRestartPeer) {
        void restartWebRtcPeer();
      }
      return;
    }

    if (message.type === "transport_signal") {
      await handleWebRtcSignal(message.body);
      return;
    }

    if (message.type === "transport_media_state") {
      state.activeTransport = normalizeTransportProtocol(message.body?.transportProtocol || state.activeTransport);
      state.transportProfile = message.body?.transportProfile || state.transportProfile;
      state.webrtcState = state.activeTransport === "webrtc" ? "connected" : state.webrtcState;
    }
  }

  function scheduleCaptureLoop() {
    stopCaptureLoop();

    const tick = async () => {
      if (!socket || socket.readyState !== WebSocket.OPEN || captureInFlight) {
        captureTimer = setTimeout(tick, state.transportProfile.frameIntervalMs);
        return;
      }

      captureInFlight = true;

      try {
        const frameState = await framePipeline.capture();
        state.streamState = {
          ...state.streamState,
          frameState
        };

        if (frameState?.state === "ready" && frameState.lastFrame) {
          const fileBuffer = readFrameFile(frameState.lastFrame.localPath);
          const sentViaWebRtc = pushFrameToWebRtc({
            fileBuffer,
            frameState
          });

          if (!sentViaWebRtc) {
            sendSocketMessage({
              type: "transport_frame",
              body: {
                sessionId,
                frameId: frameState.lastFrame.frameId,
                capturedAt: frameState.lastFrame.capturedAt,
                contentType: frameState.lastFrame.contentType,
                sizeBytes: frameState.lastFrame.sizeBytes,
                width: frameState.lastFrame.width,
                height: frameState.lastFrame.height,
                dataBase64: fileBuffer.toString("base64")
              }
            });
          }
        }
      } finally {
        captureInFlight = false;
        captureTimer = setTimeout(tick, state.transportProfile.frameIntervalMs);
      }
    };

    captureTimer = setTimeout(tick, 0);
  }

  function stopCaptureLoop() {
    if (captureTimer) {
      clearTimeout(captureTimer);
      captureTimer = null;
    }
  }

  function scheduleReconnect() {
    if (closing || reconnectTimer || state.streamState?.state === "stopped") {
      return;
    }

    reconnectAttempts += 1;
    state.transportState = "reconnecting";
    state.transportReconnectDelayMs = Math.min(1200, reconnectAttempts * 250);
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;

      try {
        await connect();
      } catch (error) {
        state.transportError = error;
        scheduleReconnect();
      }
    }, state.transportReconnectDelayMs);
  }

  function clearReconnectTimer() {
    if (!reconnectTimer) {
      return;
    }

    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  function closeSocket() {
    if (!socket) {
      return;
    }

    const activeSocket = socket;
    socket = null;

    try {
      activeSocket.close();
    } catch (error) {
      state.transportError = error;
    }
  }

  function sendSocketMessage(message) {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    socket.send(JSON.stringify(createTransportMessage(message)));
    return true;
  }

  function sendLiveControlMessage(message) {
    if (controlChannel?.readyState === "open") {
      controlChannel.send(JSON.stringify(createTransportMessage(message)));
      return true;
    }

    return sendSocketMessage(message);
  }

  function applyIncomingQualityMode(nextQualityMode) {
    state.transportProfile = adaptTransportProfile({
      qualityMode: nextQualityMode,
      metrics: state.transportMetrics
    });
    state.qualityMode = state.transportProfile.qualityMode;
    void applySenderProfile();
    sendSocketMessage({
      type: "transport_media_state",
      body: {
        sessionId,
        requestedTransport: state.requestedTransport,
        transportProtocol: state.activeTransport,
        mediaState: state.webrtcState === "connected" ? "connected" : "fallback",
        transportProfile: state.transportProfile,
        transportMetrics: state.transportMetrics
      }
    });
  }

  function applyIncomingInputEvent(event) {
    state.lastInputState = applyWindowsInputEvent({
      checks,
      streamState: state.streamState,
      event,
      probeNativeInput,
      applyNativeInput
    });
    state.transportMetrics = mergeTransportMetrics(state.transportMetrics, {
      inputDelayMs: measureInputDelayMs(event?.sentAtMs),
      sampledAtMs: Date.now()
    });

    sendSocketMessage({
      type: "transport_media_state",
      body: {
        sessionId,
        requestedTransport: state.requestedTransport,
        transportProtocol: state.activeTransport,
        mediaState: state.webrtcState === "connected" ? "connected" : "fallback",
        transportProfile: state.transportProfile,
        transportMetrics: state.transportMetrics
      }
    });
  }

  async function ensureWebRtcPeer() {
    if (peerConnection || !socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    state.webrtcState = "connecting";
    peerConnection = createPeerConnection({
      iceServers
    });
    videoSource = createVideoSource();
    videoTrack = videoSource.createTrack();
    videoSender = peerConnection.addTrack(videoTrack);
    void applySenderProfile();
    controlChannel = peerConnection.createDataChannel("deskpilot-control", {
      ordered: true
    });
    bindControlChannel(controlChannel);

    peerConnection.onicecandidate = ({ candidate }) => {
      if (!candidate) {
        return;
      }

      sendSocketMessage({
        type: "transport_signal",
        body: {
          sessionId,
          signalType: "ice_candidate",
          candidate: candidate.toJSON ? candidate.toJSON() : candidate
        }
      });
    };
    peerConnection.onconnectionstatechange = () => {
      handlePeerConnectionStateChange();
    };

    const offer = await peerConnection.createOffer({
      offerToReceiveVideo: false
    });
    await peerConnection.setLocalDescription(offer);
    sendSocketMessage({
      type: "transport_signal",
      body: {
        sessionId,
        signalType: "offer",
        description: serializeSessionDescription(peerConnection.localDescription || offer)
      }
    });
    sendSocketMessage({
      type: "transport_media_state",
      body: {
        sessionId,
        requestedTransport: state.requestedTransport,
        transportProtocol: "webrtc",
        mediaState: "connecting",
        transportProfile: state.transportProfile
      }
    });
  }

  async function handleWebRtcSignal(body = {}) {
    if (!peerConnection) {
      await ensureWebRtcPeer();
    }

    if (!peerConnection) {
      return;
    }

    if (body.signalType === "answer" && body.description) {
      await peerConnection.setRemoteDescription(createSessionDescription(body.description));
      await flushPendingRemoteIceCandidates();
      return;
    }

    if (body.signalType === "ice_candidate" && body.candidate) {
      if (!peerConnection.remoteDescription?.type) {
        pendingRemoteIceCandidates.push(body.candidate);
        return;
      }

      try {
        await peerConnection.addIceCandidate(createIceCandidate(body.candidate));
      } catch (error) {
        state.transportError = error;
      }
    }
  }

  async function restartWebRtcPeer() {
    cleanupWebRtc();
    await ensureWebRtcPeer();
  }

  function handlePeerConnectionStateChange() {
    const connectionState = peerConnection?.connectionState || "closed";

    if (connectionState === "connected") {
      clearWebRtcRestartTimer();
      state.viewerCount = Math.max(state.viewerCount, 1);
      state.webrtcState = "connected";
      state.activeTransport = "webrtc";
      state.controlPath = controlChannel?.readyState === "open" ? "webrtc" : state.controlPath;
      scheduleMetricsLoop();
      sendSocketMessage({
        type: "transport_media_state",
        body: {
          sessionId,
          requestedTransport: state.requestedTransport,
          transportProtocol: "webrtc",
          mediaState: "connected",
          transportProfile: state.transportProfile
        }
      });
      scheduleCaptureLoop();
      return;
    }

    if (["failed", "disconnected", "closed"].includes(connectionState)) {
      state.webrtcState = connectionState;
      state.activeTransport = "websocket";
      state.controlPath = "websocket";
      stopMetricsLoop();
      sendSocketMessage({
        type: "transport_media_state",
        body: {
          sessionId,
          requestedTransport: state.requestedTransport,
          transportProtocol: "websocket",
          mediaState: "fallback",
          transportProfile: state.transportProfile
        }
      });
      scheduleCaptureLoop();
      scheduleWebRtcPeerRestart();
    }
  }

  function bindControlChannel(channel) {
    channel.onopen = () => {
      state.controlPath = "webrtc";
    };
    channel.onclose = () => {
      if (state.controlPath === "webrtc") {
        state.controlPath = "websocket";
      }
    };
    channel.onmessage = ({ data }) => {
      try {
        const message = parseTransportMessage(data);

        if (message.type === "transport_input") {
          applyIncomingInputEvent(message.body?.event || message.body);
          return;
        }

        if (message.type === "transport_quality") {
          applyIncomingQualityMode(message.body?.qualityMode);
          sendSocketMessage({
            type: "transport_quality",
            body: {
              sessionId,
              qualityMode: state.qualityMode
            }
          });
          scheduleCaptureLoop();
        }
      } catch (error) {
        state.transportError = error;
      }
    };
  }

  function cleanupWebRtc() {
    pendingRemoteIceCandidates = [];
    clearWebRtcRestartTimer();
    stopMetricsLoop();

    if (controlChannel) {
      try {
        controlChannel.close();
      } catch (error) {
        state.transportError = error;
      }
      controlChannel = null;
    }

    if (videoTrack) {
      try {
        videoTrack.stop();
      } catch (error) {
        state.transportError = error;
      }
      videoTrack = null;
    }

    if (peerConnection) {
      try {
        peerConnection.close();
      } catch (error) {
        state.transportError = error;
      }
      peerConnection = null;
    }

    videoSource = null;
    videoSender = null;
    state.activeTransport = "websocket";
    state.controlPath = "websocket";
    state.webrtcState = "idle";
  }

  function pushFrameToWebRtc({
    fileBuffer,
    frameState
  }) {
    if (!videoSource || state.webrtcState !== "connected") {
      return false;
    }

    try {
      const i420Frame = decodeVideoFrame({
        fileBuffer,
        frameState
      });
      videoSource.onFrame(i420Frame);
      return true;
    } catch (error) {
      state.transportError = error;
      state.activeTransport = "websocket";
      state.webrtcState = "fallback";
      state.controlPath = "websocket";
      sendSocketMessage({
        type: "transport_media_state",
        body: {
          sessionId,
          requestedTransport: state.requestedTransport,
          transportProtocol: "websocket",
          mediaState: "fallback",
          transportProfile: state.transportProfile
        }
      });
      return false;
    }
  }

  async function applySenderProfile() {
    await applyNodeSenderProfile({
      sender: videoSender,
      transportProfile: state.transportProfile
    });
  }

  function scheduleMetricsLoop() {
    stopMetricsLoop();

    if (!peerConnection || typeof peerConnection.getStats !== "function") {
      return;
    }

    const tick = async () => {
      if (!peerConnection || state.webrtcState !== "connected") {
        metricsTimer = setTimeout(tick, metricsIntervalMs);
        return;
      }

      try {
        const nextMetrics = await summarizeWindowsPeerConnectionMetrics(peerConnection);
        state.transportMetrics = mergeTransportMetrics(state.transportMetrics, nextMetrics);
        const nextProfile = adaptTransportProfile({
          qualityMode: state.qualityMode,
          metrics: state.transportMetrics
        });
        const profileChanged = !sameTransportProfile(nextProfile, state.transportProfile);
        state.transportProfile = nextProfile;

        if (profileChanged) {
          await applySenderProfile();
          scheduleCaptureLoop();
        }

        sendSocketMessage({
          type: "transport_media_state",
          body: {
            sessionId,
            requestedTransport: state.requestedTransport,
            transportProtocol: "webrtc",
            mediaState: "connected",
            transportProfile: state.transportProfile,
            transportMetrics: state.transportMetrics
          }
        });
      } catch (error) {
        state.transportError = error;
      } finally {
        metricsTimer = setTimeout(tick, metricsIntervalMs);
        metricsTimer?.unref?.();
      }
    };

    metricsTimer = setTimeout(tick, metricsIntervalMs);
    metricsTimer?.unref?.();
  }

  function scheduleWebRtcPeerRestart() {
    if (
      closing
      || webrtcRestartTimer
      || state.requestedTransport !== "webrtc"
      || state.viewerCount <= 0
      || !socket
      || socket.readyState !== WebSocket.OPEN
      || state.streamState?.state === "stopped"
    ) {
      return;
    }

    webrtcRestartTimer = setTimeout(async () => {
      webrtcRestartTimer = null;

      if (
        closing
        || state.requestedTransport !== "webrtc"
        || state.viewerCount <= 0
        || !socket
        || socket.readyState !== WebSocket.OPEN
      ) {
        return;
      }

      try {
        await restartWebRtcPeer();
      } catch (error) {
        state.transportError = error;
      }
    }, 250);
    webrtcRestartTimer?.unref?.();
  }

  function clearWebRtcRestartTimer() {
    if (!webrtcRestartTimer) {
      return;
    }

    clearTimeout(webrtcRestartTimer);
    webrtcRestartTimer = null;
  }

  function stopMetricsLoop() {
    if (!metricsTimer) {
      return;
    }

    clearTimeout(metricsTimer);
    metricsTimer = null;
  }

  async function flushPendingRemoteIceCandidates() {
    if (!peerConnection || pendingRemoteIceCandidates.length === 0) {
      return;
    }

    const queuedCandidates = [...pendingRemoteIceCandidates];
    pendingRemoteIceCandidates = [];

    for (const candidate of queuedCandidates) {
      try {
        await peerConnection.addIceCandidate(createIceCandidate(candidate));
      } catch (error) {
        state.transportError = error;
        break;
      }
    }
  }

  function serializeSessionDescription(description) {
    return {
      type: description.type,
      sdp: description.sdp
    };
  }
}

export function captureWindowsSessionFrame({
  sessionId,
  outputPath = null,
  now = () => new Date().toISOString(),
  captureFrame = defaultWindowsFrameCapture
}) {
  const capturedAt = now();
  const localPath = outputPath || buildWindowsFrameOutputPath({ sessionId });
  const nativeFrame = captureFrame({
    outputPath: localPath
  }) || {};

  return {
    frameId: createWindowsFrameId({
      sessionId,
      capturedAt
    }),
    sessionId,
    capturedAt,
    localPath: nativeFrame.localPath || localPath,
    contentType: nativeFrame.contentType || "image/png",
    sizeBytes: nativeFrame.sizeBytes || 0,
    width: nativeFrame.width || null,
    height: nativeFrame.height || null,
    source: nativeFrame.source || "powershell"
  };
}

export function createWindowsSessionFramePipeline({
  sessionId,
  checks = {},
  captureCapability = null,
  probeNativeCapture = probeDefaultWindowsCaptureCapability,
  captureFrame = defaultWindowsFrameCapture,
  outputPath = null,
  now = () => new Date().toISOString()
} = {}) {
  let state = createWindowsFramePipelineState({
    state: "idle",
    active: false,
    captureCapability: captureCapability || detectWindowsCaptureCapability({
      checks,
      probeNativeCapture
    }),
    result: createPlainEnglishResult({
      kind: "info",
      title: "Windows frame capture is waiting",
      message: "DeskPilot has not started the Windows frame pipeline yet.",
      nextStep: "Start a live Windows session to capture the first frame."
    })
  });

  return {
    getState,
    start,
    capture,
    stop
  };

  function getState() {
    return state;
  }

  async function start() {
    return capture();
  }

  async function capture() {
    if (state.captureCapability?.state === "blocked") {
      state = createWindowsFramePipelineState({
        state: "blocked",
        active: false,
        captureCapability: state.captureCapability,
        result: createPlainEnglishResult({
          kind: "warning",
          title: "Windows frame capture is blocked",
          message: "DeskPilot still needs screen capture permission before it can grab live Windows frames.",
          nextStep: "Turn on screen capture for this host, then retry the session."
        })
      });

      return state;
    }

    if (state.captureCapability?.state === "unavailable") {
      state = createWindowsFramePipelineState({
        state: "unavailable",
        active: false,
        captureCapability: state.captureCapability,
        result: createPlainEnglishResult({
          kind: "warning",
          title: "Windows frame capture is unavailable",
          message: "DeskPilot could not confirm a native Windows frame path on this host.",
          nextStep: "Retry from a fuller Windows runtime or reinstall the host prerequisites."
        })
      });

      return state;
    }

    try {
      const lastFrame = await captureWindowsSessionFrame({
        sessionId,
        outputPath,
        now,
        captureFrame
      });

      state = createWindowsFramePipelineState({
        state: "ready",
        active: true,
        captureCapability: state.captureCapability,
        lastFrame,
        result: createPlainEnglishResult({
          kind: "success",
          title: "Windows frame capture is live",
          message: "DeskPilot captured a live Windows frame for this session.",
          nextStep: "Keep the session open while DeskPilot refreshes the shared view."
        })
      });
    } catch (error) {
      state = createWindowsFramePipelineState({
        state: "error",
        active: false,
        captureCapability: state.captureCapability,
        error,
        result: createPlainEnglishResult({
          kind: "warning",
          title: "Windows frame capture needs another try",
          message: error?.message || "DeskPilot could not capture a Windows frame for this session.",
          nextStep: "Retry the session after the Windows host settles."
        })
      });
    }

    return state;
  }

  function stop(reason = "DeskPilot paused Windows frame capture because the session is not active.") {
    state = createWindowsFramePipelineState({
      state: "stopped",
      active: false,
      captureCapability: state.captureCapability,
      lastFrame: state.lastFrame,
      result: createPlainEnglishResult({
        kind: "info",
        title: "Windows frame capture is paused",
        message: reason,
        nextStep: "Start or reconnect the session to capture fresh Windows frames again."
      })
    });

    return state;
  }
}

async function recoverPersistedWindowsStream({
  signalingService,
  presenceRuntime,
  accountId,
  deviceId,
  sessionId
}) {
  if (typeof signalingService?.readPersistedSession !== "function") {
    return null;
  }

  const session = await signalingService.readPersistedSession({
    accountId,
    sessionId
  });

  if (!session || isTerminalSessionStatus(session.status)) {
    return null;
  }

  const presence = presenceRuntime
    ? presenceRuntime.applyPersistedDevice(
        buildRecoveredWindowsPresenceDevice({
          existingDevice: presenceRuntime.getState()?.device || null,
          accountId,
          deviceId,
          session
        })
      )
    : null;

  return {
    state: "reconnecting",
    ok: false,
    session,
    presence,
    syncStatus: null,
    result: createPlainEnglishResult({
      kind: "warning",
      title: "Windows session is recovering",
      message: session.status === "reconnecting"
        ? "DeskPilot found the last Windows session and is keeping the reconnect path visible after the interruption."
        : "DeskPilot found a saved Windows session and is reopening it carefully after the interruption.",
      nextStep: "Use reconnect when you are ready, or panic disconnect if this session should close."
    })
  };
}

function createWindowsMissingRecoveryState() {
  return {
    state: "stopped",
    ok: true,
    session: null,
    presence: null,
    syncStatus: null,
    result: createPlainEnglishResult({
      kind: "info",
      title: "No live Windows session needed recovery",
      message: "DeskPilot did not find an unfinished Windows session to recover.",
      nextStep: "Start a new stream when you are ready."
    })
  };
}

function buildRecoveredWindowsPresenceDevice({
  existingDevice,
  accountId,
  deviceId,
  session
}) {
  const activeSession = !isTerminalSessionStatus(session.status);
  const reconnectingSession = session.status === "reconnecting" || session.status === "ready" || session.status === "pending";

  return {
    deviceId: session.deviceId || existingDevice?.deviceId || deviceId,
    ownerUid: accountId,
    platform: "windows",
    label: existingDevice?.label || "Windows host",
    agentVersion: existingDevice?.agentVersion || "0.0.0",
    status: reconnectingSession ? "connecting" : "online",
    preferredPromptMode: existingDevice?.preferredPromptMode || "guided",
    currentQueueItemId: session.queueItemId || existingDevice?.currentQueueItemId || null,
    currentSessionId: activeSession ? session.sessionId : null,
    online: reconnectingSession ? false : true,
    lastHeartbeatAt: existingDevice?.lastHeartbeatAt || null,
    createdAt: existingDevice?.createdAt || session.startedAt || session.updatedAt || new Date().toISOString(),
    updatedAt: session.updatedAt || existingDevice?.updatedAt || new Date().toISOString()
  };
}

export function renderWindowsStreamingShell({
  account = null,
  device = null,
  streamState,
  uploads = []
}) {
  const latestUpload = pickLatestWindowsUpload({
    uploads,
    deviceId: device?.deviceId || streamState?.presence?.device?.deviceId || streamState?.session?.deviceId || null,
    sessionId: streamState?.session?.sessionId || null
  });

  return renderWindowsShellFrame({
    eyebrow: "DeskPilot Host",
    title: device?.label || "Windows screen stream",
    intro: "Screen streaming is separate from later input-control work so the host can start sharing safely before control is enabled.",
    status: streamState?.result || createPlainEnglishResult({
      kind: "info",
      title: "Screen stream is waiting to start",
      message: "DeskPilot has not announced this Windows stream yet.",
      nextStep: "Start the stream when you are ready to share the screen."
    }),
    rows: [
      {
        label: "Account",
        value: account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"
      },
      {
        label: "Device",
        value: device?.label || device?.deviceId || "Windows host"
      },
      {
        label: "Stream state",
        value: humanizeWindowsStreamState(streamState?.state)
      },
      {
        label: "Host status",
        value: humanizeWindowsHostPresenceState(streamState?.presence?.device?.status || device?.status)
      },
      {
        label: "Native capture",
        value: describeWindowsCaptureCapability(streamState?.captureCapability)
      },
      {
        label: "Session quality",
        value: humanizeWindowsSessionQuality(streamState?.qualityLabel)
      },
      {
        label: "Control mode",
        value: humanizeWindowsControlState(streamState?.controlState)
      },
      {
        label: "Input control",
        value: describeWindowsInputRow(streamState)
      },
      {
        label: "Latest frame",
        value: describeWindowsFrameState(streamState?.frameState)
      },
      {
        label: "Latest saved file",
        value: latestUpload ? describeWindowsUpload(latestUpload) : "No saved files yet"
      }
    ],
    footer: "This host view keeps live streaming and saved-file visibility together without exposing the raw owner storage path."
  });
}

export function evaluateWindowsBrowsePath({
  rootPaths = [],
  targetPath,
  checks = {}
}) {
  return evaluateFileBrowserPath({
    platform: "windows",
    rootPaths,
    targetPath,
    checks
  });
}

export function createWindowsUploadTarget({
  authenticatedAccountId,
  accountId,
  deviceId,
  relativePath
}) {
  return createOwnerStorageTarget({
    authenticatedAccountId,
    accountId,
    prefix: `accounts/${accountId}/uploads/${deviceId}`,
    relativePath,
    successTitle: "Upload path is ready",
    successMessage: "DeskPilot prepared an owner-scoped upload path for this Windows host."
  });
}

export async function persistWindowsUploadMetadata({
  authenticatedAccountId,
  accountId,
  deviceId,
  relativePath,
  uploadId = null,
  queueItemId = null,
  contentType = "application/octet-stream",
  sizeBytes = 0,
  status = "available",
  firestore = null,
  writeUpload = null,
  now = () => new Date().toISOString()
}) {
  return persistWindowsStorageMetadata({
    target: createWindowsUploadTarget({
      authenticatedAccountId,
      accountId,
      deviceId,
      relativePath
    }),
    accountId,
    deviceId,
    sessionId: null,
    queueItemId,
    uploadId,
    relativePath,
    uploadKind: "upload",
    contentType,
    sizeBytes,
    status,
    firestore,
    writeUpload,
    now
  });
}

export function createWindowsArtifactPath({
  authenticatedAccountId,
  accountId,
  sessionId,
  relativePath
}) {
  return createOwnerStorageTarget({
    authenticatedAccountId,
    accountId,
    prefix: `accounts/${accountId}/artifacts/${sessionId}`,
    relativePath,
    successTitle: "Artifact path is ready",
    successMessage: "DeskPilot prepared an owner-scoped artifact path for this Windows session."
  });
}

export function checkWindowsInputControl({
  checks = {},
  streamState,
  inputCapability = null,
  probeNativeInput = probeDefaultWindowsInputCapability
}) {
  if (streamState?.state !== "active" || streamState?.ok !== true) {
    return {
      ok: false,
      state: "blocked",
      inputCapability: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows control is waiting on a live session",
        message: "DeskPilot only enables Windows control after the stream is live and stable.",
        nextStep: "Start the Windows session before sending keyboard or pointer input."
      })
    };
  }

  if (checks.input === false) {
    return {
      ok: false,
      state: "blocked",
      inputCapability: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows control needs permission",
        message: "DeskPilot still needs input control permission before it can send keyboard or pointer events to this host.",
        nextStep: "Turn on input control for this Windows host, then retry the action."
      })
    };
  }

  const resolvedInputCapability = inputCapability || detectWindowsInputCapability({
    checks,
    probeNativeInput
  });

  if (resolvedInputCapability.state === "unavailable") {
    return {
      ok: false,
      state: "unsupported",
      inputCapability: resolvedInputCapability,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows control is not available yet",
        message: "DeskPilot could not confirm a native Windows input path on this host.",
        nextStep: "Retry from a fuller Windows runtime or reinstall the host prerequisites."
      })
    };
  }

  if (resolvedInputCapability.state === "limited") {
    return {
      ok: true,
      state: "limited",
      inputCapability: resolvedInputCapability,
      result: createPlainEnglishResult({
        kind: "info",
        title: "Windows control is partly ready",
        message: "DeskPilot can send some Windows input actions, but fuller control is still limited on this host.",
        nextStep: "Use the supported actions or finish the native helper setup for fuller control."
      })
    };
  }

  return {
    ok: true,
    state: "allowed",
    inputCapability: resolvedInputCapability,
    result: createPlainEnglishResult({
      kind: "success",
      title: "Windows control is ready",
      message: "DeskPilot can send bounded keyboard and pointer input to this live Windows session.",
      nextStep: "Send one action at a time while the session stays active."
    })
  };
}

export function applyWindowsInputEvent({
  checks = {},
  streamState,
  event,
  inputCapability = null,
  probeNativeInput = probeDefaultWindowsInputCapability,
  applyNativeInput = applyDefaultWindowsNativeInputEvent
}) {
  const inputState = checkWindowsInputControl({
    checks,
    streamState,
    inputCapability,
    probeNativeInput
  });

  if (!inputState.ok && inputState.state !== "limited") {
    return inputState;
  }

  if (!supportsWindowsInputAction({
    inputCapability: inputState.inputCapability,
    action: event?.action
  })) {
    return {
      ok: false,
      state: "unsupported",
      inputCapability: inputState.inputCapability,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "That Windows control action is not ready yet",
        message: describeWindowsUnsupportedInputAction({
          action: event?.action,
          inputCapability: inputState.inputCapability
        }),
        nextStep: "Use a supported action or finish the native Windows control helper setup."
      })
    };
  }

  try {
    applyNativeInput({
      event,
      inputCapability: inputState.inputCapability
    });
  } catch (error) {
    return {
      ok: false,
      state: "warning",
      inputCapability: inputState.inputCapability,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows control needs another try",
        message: error?.message || "DeskPilot could not apply that Windows control action right now.",
        nextStep: "Retry the action after the host finishes reconnecting."
      })
    };
  }

  return {
    ok: true,
    state: inputState.state === "limited" ? "limited" : "allowed",
    inputCapability: inputState.inputCapability,
    result: createPlainEnglishResult({
      kind: "success",
      title: "Windows control action was applied",
      message: describeWindowsAppliedInputAction(event),
      nextStep: "Keep the session active while DeskPilot continues sending bounded control actions."
    })
  };
}

export async function persistWindowsArtifactMetadata({
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  queueItemId = null,
  relativePath,
  uploadId = null,
  contentType = "application/octet-stream",
  sizeBytes = 0,
  status = "available",
  firestore = null,
  writeUpload = null,
  now = () => new Date().toISOString()
}) {
  return persistWindowsStorageMetadata({
    target: createWindowsArtifactPath({
      authenticatedAccountId,
      accountId,
      sessionId,
      relativePath
    }),
    accountId,
    deviceId,
    sessionId,
    queueItemId,
    uploadId,
    relativePath,
    uploadKind: "artifact",
    contentType,
    sizeBytes,
    status,
    firestore,
    writeUpload,
    now
  });
}

function renderWindowsShellFrame({
  eyebrow,
  title,
  intro,
  status,
  rows,
  footer
}) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body>
    <main data-app="deskpilot-windows-host">
      <p>${escapeHtml(eyebrow)}</p>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(intro)}</p>
      <section aria-label="Host status">
        <h2>${escapeHtml(status.title)}</h2>
        <p>${escapeHtml(status.message)}</p>
        <p>${escapeHtml(status.nextStep || "")}</p>
      </section>
      <section aria-label="Host details">
        <ul>
          ${rows.map((row) => `<li><strong>${escapeHtml(row.label)}:</strong> ${escapeHtml(row.value)}</li>`).join("")}
        </ul>
      </section>
      <footer>${escapeHtml(footer)}</footer>
    </main>
  </body>
</html>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function humanizeWindowsRegistrationStatus(status) {
  switch (status) {
    case "registered":
      return "ready and saved";
    case "refreshed":
      return "record refreshed";
    case "needs_attention":
      return "needs attention";
    case "retrying":
      return "waiting for retry";
    case "blocked":
      return "access blocked";
    case "duplicate":
      return "duplicate device";
    default:
      return "waiting to start";
  }
}

function resolveWindowsRegistrationFailureStatus(result) {
  if (result.title === "Access is still blocked") {
    return "blocked";
  }

  return "retrying";
}

function buildWindowsPresenceRetry({
  syncEngine,
  accountId,
  deviceId,
  deviceLabel,
  agentVersion,
  preferredPromptMode,
  existingDevice,
  currentQueueItemId,
  currentSessionId,
  now
}) {
  const timestamp = now();
  const device = {
    deviceId,
    ownerUid: accountId,
    platform: "windows",
    label: deviceLabel,
    agentVersion,
    status: "connecting",
    preferredPromptMode,
    currentQueueItemId: resolvePresenceField(currentQueueItemId, existingDevice?.currentQueueItemId),
    currentSessionId: resolvePresenceField(currentSessionId, existingDevice?.currentSessionId),
    online: false,
    lastHeartbeatAt: existingDevice?.lastHeartbeatAt || null,
    createdAt: existingDevice?.createdAt || timestamp,
    updatedAt: timestamp
  };

  syncEngine.upsertLocalDevice(device);
  const syncSnapshot = syncEngine.noteRetry(
    "DeskPilot lost the account connection for this Windows PC, but it will keep retrying in the background."
  );

  return {
    status: "retrying",
    device,
    syncSnapshot,
    result: createPlainEnglishResult({
      kind: "info",
      title: "Windows host will reconnect",
      message: "DeskPilot could not refresh this Windows heartbeat right now, so the host switched into a reconnecting state.",
      nextStep: "Keep this Windows PC open and online while DeskPilot restores the account connection."
    })
  };
}

function buildWindowsPersistedPresenceState({
  syncEngine,
  device
}) {
  syncEngine.upsertLocalDevice(device);

  if (device?.status === "connecting") {
    return {
      status: "retrying",
      device,
      syncSnapshot: syncEngine.getSnapshot(),
      result: createPlainEnglishResult({
        kind: "info",
        title: "Windows host is reconnecting",
        message: "DeskPilot restored the last saved Windows host state and is waiting for the next live heartbeat.",
        nextStep: "Keep this Windows PC open while DeskPilot reconnects the host state."
      })
    };
  }

  return {
    status: device?.status === "needs_attention" ? "needs_attention" : "heartbeat",
    device,
    syncSnapshot: syncEngine.getSnapshot(),
    result: createPlainEnglishResult({
      kind: device?.status === "needs_attention" ? "warning" : "success",
      title: device?.status === "needs_attention" ? "Windows host needs attention" : "Windows host heartbeat is live",
      message: device?.status === "needs_attention"
        ? "DeskPilot has not seen a fresh Windows heartbeat lately, so this host needs attention before another live session starts."
        : "DeskPilot matched this Windows host to the latest saved device state.",
      nextStep: device?.status === "needs_attention"
        ? "Open this Windows host and let it refresh its heartbeat."
        : "Keep this Windows PC open while DeskPilot keeps the heartbeat fresh."
    })
  };
}

function resolveWindowsPresenceStatus({
  lifecycle,
  existingDevice
}) {
  if (!existingDevice) {
    return "registered";
  }

  if (lifecycle === "heartbeat") {
    return "heartbeat";
  }

  return "refreshed";
}

function resolveWindowsPresenceTitle({
  lifecycle,
  existingDevice
}) {
  if (!existingDevice) {
    return "Windows host registration is complete";
  }

  if (lifecycle === "heartbeat") {
    return "Windows host heartbeat is live";
  }

  return "Windows host registration was refreshed";
}

function resolveWindowsPresenceMessage({
  lifecycle,
  existingDevice
}) {
  if (!existingDevice) {
    return "DeskPilot added this Windows host to the signed-in account device list.";
  }

  if (lifecycle === "heartbeat") {
    return "DeskPilot refreshed this Windows heartbeat so the signed-in account still sees the host as live.";
  }

  return "DeskPilot refreshed this Windows host in the signed-in account device list.";
}

function normalizeWindowsStreamState(state, response, presence = null, captureCapability = null) {
  return {
    state,
    ok: response.ok,
    session: response.session || null,
    presence,
    captureCapability,
    syncStatus: response.syncStatus || null,
    result: createPlainEnglishResult({
      kind:
        state === "active" && response.ok
          ? "success"
          : state === "stopped" && response.ok
            ? "info"
            : "warning",
      title: response.result.title,
      message: response.result.message,
      nextStep: response.result.nextStep
    })
  };
}

async function callWindowsPersistedSignal({
  persistedCall,
  legacyCall,
  canPersist
}) {
  if (!canPersist) {
    return legacyCall();
  }

  try {
    return await persistedCall();
  } catch (error) {
    if (!shouldFallbackToLegacyWindowsSignal(error)) {
      throw error;
    }

    return legacyCall();
  }
}

function shouldFallbackToLegacyWindowsSignal(error) {
  const text = typeof error?.message === "string"
    ? error.message.toLowerCase()
    : "";

  return text.includes("deskpilot needs deskpilot_firebase_project_id")
    || text.includes("gcloud_project");
}

function humanizeWindowsStreamState(state) {
  switch (state) {
    case "active":
      return "sharing screen";
    case "stopped":
      return "stream stopped";
    case "reconnecting":
      return "reconnecting";
    default:
      return "waiting to start";
  }
}

function humanizeWindowsHostPresenceState(status) {
  switch (status) {
    case "online":
      return "online and ready";
    case "connecting":
      return "reconnecting";
    case "needs_attention":
      return "needs attention";
    case "offline":
      return "offline";
    default:
      return "waiting for host status";
  }
}

export function detectWindowsCaptureCapability({
  checks = {},
  platform = process.platform,
  probeNativeCapture = probeDefaultWindowsCaptureCapability
} = {}) {
  const runtimePlatform = checks.platform || platform;

  if (checks.screen === false) {
    return {
      ok: false,
      state: "blocked",
      driver: null,
      displayCapture: false,
      windowCapture: false,
      frameFormat: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows capture needs permission",
        message: "DeskPilot still needs the signed-in owner to allow screen capture for this Windows host.",
        nextStep: "Turn on screen capture for this Windows host, then retry the live session."
      })
    };
  }

  if (runtimePlatform !== "win32") {
    return {
      ok: false,
      state: "unavailable",
      driver: null,
      displayCapture: false,
      windowCapture: false,
      frameFormat: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows capture is not available here",
        message: "DeskPilot could not find a Windows runtime on this host, so native Windows capture is unavailable.",
        nextStep: "Run this host on Windows to unlock native capture."
      })
    };
  }

  const nativeCapability = probeNativeCapture() || {};

  if (!nativeCapability.available) {
    return {
      ok: false,
      state: "unavailable",
      driver: nativeCapability.driver || null,
      displayCapture: false,
      windowCapture: false,
      frameFormat: nativeCapability.frameFormat || null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows capture is not ready yet",
        message: nativeCapability.message || "DeskPilot could not confirm a native Windows capture path on this host yet.",
        nextStep: "Install the Windows host prerequisites or retry from a fuller Windows runtime."
      })
    };
  }

  return {
    ok: true,
    state: "ready",
    driver: nativeCapability.driver || "powershell",
    displayCapture: nativeCapability.displayCapture !== false,
    windowCapture: nativeCapability.windowCapture !== false,
    frameFormat: nativeCapability.frameFormat || "image/png",
    result: createPlainEnglishResult({
      kind: "success",
      title: "Windows capture is ready",
      message: nativeCapability.message || "DeskPilot can use the current Windows runtime for live screen capture.",
      nextStep: "Start the live session when you are ready to share this Windows desktop."
    })
  };
}

function describeWindowsCaptureCapability(captureCapability) {
  if (!captureCapability) {
    return "Checking native capture";
  }

  switch (captureCapability.state) {
    case "ready":
      return `ready via ${captureCapability.driver || "native capture"}`;
    case "blocked":
      return "needs screen capture permission";
    case "unavailable":
      return "not available on this host";
    default:
      return "Checking native capture";
  }
}

function describeWindowsFrameState(frameState) {
  if (!frameState) {
    return "Waiting for the first live frame";
  }

  if (frameState.state === "ready" && frameState.lastFrame) {
    const dimensions = frameState.lastFrame.width && frameState.lastFrame.height
      ? `${frameState.lastFrame.width}x${frameState.lastFrame.height}`
      : "size pending";
    const sizeBytes = Number.isFinite(frameState.lastFrame.sizeBytes)
      ? `${frameState.lastFrame.sizeBytes} bytes`
      : "size pending";

    return `last frame ready • ${dimensions} • ${sizeBytes}`;
  }

  switch (frameState.state) {
    case "blocked":
      return "needs screen capture permission";
    case "unavailable":
      return "native frame capture is unavailable";
    case "error":
      return "frame capture needs another try";
    case "stopped":
      return "frame pipeline stopped";
    default:
      return "Waiting for the first live frame";
  }
}

function describeWindowsInputRow(streamState) {
  if (streamState?.state !== "active") {
    return "Waiting for a live session.";
  }

  switch (streamState?.controlState) {
    case "control_ready":
      return "Active control is ready.";
    case "keyboard_only":
      return "Keyboard control is ready, but pointer control is limited.";
    case "permission_blocked":
      return "Control is waiting on Windows input permission.";
    case "view_only":
      return "This session is view-only on this host.";
    default:
      return "Ready when Windows input permission is allowed.";
  }
}

function humanizeWindowsSessionQuality(qualityLabel) {
  switch (qualityLabel) {
    case "balanced":
      return "balanced";
    case "limited":
      return "limited";
    case "recovering":
      return "recovering";
    case "stopped":
      return "stopped";
    default:
      return "starting";
  }
}

function humanizeWindowsControlState(controlState) {
  switch (controlState) {
    case "control_ready":
      return "control active";
    case "keyboard_only":
      return "keyboard only";
    case "permission_blocked":
      return "needs permission";
    case "view_only":
      return "view only";
    case "paused":
      return "paused";
    default:
      return "waiting";
  }
}

export function detectWindowsInputCapability({
  checks = {},
  platform = process.platform,
  probeNativeInput = probeDefaultWindowsInputCapability
} = {}) {
  const runtimePlatform = checks.platform || platform;

  if (checks.input === false) {
    return {
      ok: false,
      state: "blocked",
      driver: null,
      pointer: false,
      keyboard: false,
      scroll: false,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows input needs permission",
        message: "DeskPilot still needs the owner to allow Windows input control on this host.",
        nextStep: "Turn on input control permission, then retry the live session."
      })
    };
  }

  if (runtimePlatform !== "win32") {
    return {
      ok: false,
      state: "unavailable",
      driver: null,
      pointer: false,
      keyboard: false,
      scroll: false,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows input is not available here",
        message: "DeskPilot could not find a Windows runtime on this host, so native Windows control is unavailable.",
        nextStep: "Run this host on Windows to unlock native control."
      })
    };
  }

  const nativeInput = probeNativeInput() || {};
  const pointer = nativeInput.pointer === true;
  const keyboard = nativeInput.keyboard === true;
  const scroll = nativeInput.scroll === true;

  if (!pointer && !keyboard && !scroll) {
    return {
      ok: false,
      state: "unavailable",
      driver: nativeInput.driver || null,
      pointer,
      keyboard,
      scroll,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Windows input is not ready yet",
        message: nativeInput.message || "DeskPilot could not confirm a native Windows input path on this host yet.",
        nextStep: "Install the Windows host prerequisites or retry from a fuller Windows runtime."
      })
    };
  }

  if (pointer && keyboard && scroll) {
    return {
      ok: true,
      state: "ready",
      driver: nativeInput.driver || "powershell",
      pointer,
      keyboard,
      scroll,
      result: createPlainEnglishResult({
        kind: "success",
        title: "Windows input is ready",
        message: nativeInput.message || "DeskPilot can use the current Windows runtime for bounded control input.",
        nextStep: "Start the live session when you are ready to control this host."
      })
    };
  }

  return {
    ok: true,
    state: "limited",
    driver: nativeInput.driver || "powershell",
    pointer,
    keyboard,
    scroll,
    result: createPlainEnglishResult({
      kind: "info",
      title: "Windows input is partly ready",
      message: nativeInput.message || "DeskPilot can send some native Windows input, but fuller control is still limited on this host.",
      nextStep: "Use the supported actions or finish the native helper setup."
    })
  };
}

async function persistWindowsStorageMetadata({
  target,
  accountId,
  deviceId,
  sessionId,
  queueItemId,
  uploadId,
  relativePath,
  uploadKind,
  contentType,
  sizeBytes,
  status,
  firestore,
  writeUpload,
  now
}) {
  if (!target.allowed) {
    return {
      ok: false,
      upload: null,
      result: target.result
    };
  }

  const timestamp = now();
  const upload = {
    uploadId: uploadId || createWindowsStorageMetadataId({
      deviceId,
      sessionId,
      relativePath,
      timestamp
    }),
    ownerUid: accountId,
    deviceId,
    sessionId,
    queueItemId,
    uploadKind,
    displayName: summarizeWindowsStoredFileName(relativePath),
    path: target.path,
    contentType,
    sizeBytes,
    status,
    errorCode: null,
    errorMessage: null,
    createdAt: timestamp,
    updatedAt: timestamp
  };

  try {
    await writeFirestoreUpload({
      accountId,
      upload,
      firestore,
      writeUpload
    });
  } catch (error) {
    return {
      ok: false,
      upload,
      result: mapSyncFailure(error)
    };
  }

  return {
    ok: true,
    upload,
    result: createPlainEnglishResult({
      kind: "success",
      title: uploadKind === "artifact" ? "Artifact metadata is saved" : "Upload metadata is saved",
      message: `${upload.displayName} is now visible in the signed-in account without exposing the full storage path.`,
      nextStep: "Open the related session or device view when you want to review this file."
    })
  };
}

function pickLatestWindowsUpload({
  uploads,
  deviceId,
  sessionId
}) {
  return (uploads ?? [])
    .filter((upload) =>
      (sessionId && upload.sessionId === sessionId)
      || (deviceId && upload.deviceId === deviceId)
    )
    .sort((left, right) => (right.updatedAt ?? "").localeCompare(left.updatedAt ?? ""))[0] || null;
}

function describeWindowsUpload(upload) {
  return `${upload.displayName || summarizeWindowsStoredFileName(upload.path)} • ${humanizeWindowsUploadStatus(upload.status)}`;
}

function humanizeWindowsUploadStatus(status) {
  switch (status) {
    case "available":
      return "ready";
    case "uploading":
      return "uploading";
    case "failed":
      return "needs another try";
    case "cancelled":
      return "cancelled";
    default:
      return "waiting";
  }
}

function summarizeWindowsStoredFileName(pathOrRelativePath) {
  const normalized = String(pathOrRelativePath || "").replaceAll("\\", "/");
  const parts = normalized.split("/").filter(Boolean);
  return parts[parts.length - 1] || "saved file";
}

function createWindowsStorageMetadataId({
  deviceId,
  sessionId,
  relativePath,
  timestamp
}) {
  return [deviceId || "device", sessionId || "upload", summarizeWindowsStoredFileName(relativePath), timestamp]
    .join("-")
    .replace(/[^a-zA-Z0-9-_]/g, "-");
}

function createOwnerStorageTarget({
  authenticatedAccountId,
  accountId,
  prefix,
  relativePath,
  successTitle,
  successMessage
}) {
  if (!authenticatedAccountId || authenticatedAccountId !== accountId) {
    return {
      allowed: false,
      path: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "This storage path belongs to a different account",
        message: "DeskPilot only writes uploads and artifacts into the signed-in owner account.",
        nextStep: "Sign in with the correct DeskPilot account and try again."
      })
    };
  }

  const cleanRelativePath = normalizeRelativeStoragePath(relativePath);

  if (!cleanRelativePath) {
    return {
      allowed: false,
      path: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "That storage path is not allowed",
        message: "DeskPilot blocked this path because it tries to leave the owner-scoped upload area.",
        nextStep: "Choose a simple relative path inside the upload or artifact folder."
      })
    };
  }

  return {
    allowed: true,
    path: `${prefix}/${cleanRelativePath}`,
    result: createPlainEnglishResult({
      kind: "success",
      title: successTitle,
      message: successMessage,
      nextStep: "Use this owner-scoped path for the next upload step."
    })
  };
}

function normalizeRelativeStoragePath(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  const normalized = value
    .replaceAll("\\", "/")
    .replace(/^\/+/, "")
    .replace(/\/+/g, "/");

  if (!normalized || normalized.split("/").some((segment) => segment === ".." || segment.length === 0)) {
    return null;
  }

  return normalized;
}

function resolvePresenceField(nextValue, currentValue) {
  return nextValue === undefined ? currentValue ?? null : nextValue;
}

function probeDefaultWindowsCaptureCapability() {
  const driver = commandExists("powershell")
    ? "powershell"
    : commandExists("pwsh")
      ? "pwsh"
      : null;

  if (!driver) {
    return {
      available: false,
      driver: "powershell",
      frameFormat: "image/png",
      message: "DeskPilot could not find a PowerShell runtime for Windows capture."
    };
  }

  return {
    available: true,
    driver,
    displayCapture: true,
    windowCapture: true,
    frameFormat: "image/png",
    message: `DeskPilot can use ${driver} for bounded Windows screen capture.`
  };
}

function probeDefaultWindowsInputCapability() {
  const driver = commandExists("powershell")
    ? "powershell"
    : commandExists("pwsh")
      ? "pwsh"
      : null;

  if (!driver) {
    return {
      driver: "powershell",
      pointer: false,
      keyboard: false,
      scroll: false,
      message: "DeskPilot could not find a PowerShell runtime for Windows input control."
    };
  }

  return {
    driver,
    pointer: true,
    keyboard: true,
    scroll: true,
    message: `DeskPilot can use ${driver} for bounded Windows input control.`
  };
}

function applyDefaultWindowsNativeInputEvent({
  event,
  inputCapability
}) {
  const command = inputCapability?.driver === "pwsh"
    ? "pwsh"
    : "powershell";

  execFileSync(command, [
    "-NoProfile",
    "-Command",
    buildWindowsNativeInputScript(event)
  ], {
    stdio: "ignore"
  });
}

function supportsWindowsInputAction({
  inputCapability,
  action
}) {
  if (!inputCapability?.ok) {
    return false;
  }

  switch (action) {
    case "pointer_move":
    case "pointer_down":
    case "pointer_up":
      return inputCapability.pointer === true;
    case "scroll":
      return inputCapability.scroll === true;
    case "key_down":
    case "key_up":
      return inputCapability.keyboard === true;
    default:
      return false;
  }
}

function describeWindowsUnsupportedInputAction({
  action,
  inputCapability
}) {
  if (["pointer_move", "pointer_down", "pointer_up"].includes(action)) {
    return inputCapability?.pointer
      ? "DeskPilot could not confirm Windows pointer control for this action yet."
      : "DeskPilot still needs the fuller native Windows pointer helper before it can move or click the pointer.";
  }

  if (action === "scroll") {
    return inputCapability?.scroll
      ? "DeskPilot could not confirm Windows scroll control for this action yet."
      : "DeskPilot still needs native Windows scroll support before it can apply this scroll action.";
  }

  return inputCapability?.keyboard
    ? "DeskPilot could not confirm the native Windows keyboard path for this action yet."
    : "DeskPilot still needs native Windows keyboard support before it can apply this key action.";
}

function describeWindowsAppliedInputAction(event) {
  switch (event?.action) {
    case "pointer_move":
      return `Pointer moved to ${event.x ?? 0}, ${event.y ?? 0}.`;
    case "pointer_down":
      return `Pointer click started at ${event.x ?? 0}, ${event.y ?? 0}.`;
    case "pointer_up":
      return `Pointer click finished at ${event.x ?? 0}, ${event.y ?? 0}.`;
    case "scroll":
      return `Scroll applied with delta ${event.deltaY ?? 0}.`;
    case "key_down":
      return `Key ${event.key || "input"} was sent to the Windows host.`;
    case "key_up":
      return `Key ${event.key || "input"} was released on the Windows host.`;
    default:
      return "Windows control action was applied.";
  }
}

function buildWindowsNativeInputScript(event) {
  const baseScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class DeskPilotInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extraInfo);
}
"@
`;

  switch (event?.action) {
    case "pointer_move":
      return `${baseScript}[DeskPilotInput]::SetCursorPos(${Number(event.x ?? 0)}, ${Number(event.y ?? 0)}) | Out-Null`;
    case "pointer_down":
      return `${baseScript}[DeskPilotInput]::SetCursorPos(${Number(event.x ?? 0)}, ${Number(event.y ?? 0)}) | Out-Null; [DeskPilotInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)`;
    case "pointer_up":
      return `${baseScript}[DeskPilotInput]::SetCursorPos(${Number(event.x ?? 0)}, ${Number(event.y ?? 0)}) | Out-Null; [DeskPilotInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)`;
    case "scroll":
      return `${baseScript}[DeskPilotInput]::mouse_event(0x0800, 0, 0, ${Math.trunc(event.deltaY ?? 0)}, [UIntPtr]::Zero)`;
    case "key_down":
      return `${baseScript}[DeskPilotInput]::keybd_event(${resolveWindowsVirtualKey(event.key)}, 0, 0, [UIntPtr]::Zero)`;
    case "key_up":
      return `${baseScript}[DeskPilotInput]::keybd_event(${resolveWindowsVirtualKey(event.key)}, 0, 0x0002, [UIntPtr]::Zero)`;
    default:
      throw new Error("Unsupported Windows input action.");
  }
}

function resolveWindowsVirtualKey(key) {
  const value = String(key || "").toLowerCase();

  if (value.length === 1) {
    const code = value.toUpperCase().charCodeAt(0);

    if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90)) {
      return code;
    }
  }

  switch (value) {
    case "enter":
      return 0x0d;
    case "tab":
      return 0x09;
    case "escape":
    case "esc":
      return 0x1b;
    case "space":
      return 0x20;
    case "arrowleft":
    case "left":
      return 0x25;
    case "arrowup":
    case "up":
      return 0x26;
    case "arrowright":
    case "right":
      return 0x27;
    case "arrowdown":
    case "down":
      return 0x28;
    default:
      throw new Error(`Unsupported Windows key: ${key || "unknown"}`);
  }
}

async function attachWindowsFramePipelineState({
  streamState,
  framePipeline,
  stopReason = null
}) {
  if (!framePipeline) {
    return streamState;
  }

  if (streamState?.state === "active" && streamState?.ok === true) {
    const frameState = await framePipeline.start();

    return {
      ...streamState,
      frameState
    };
  }

  const frameState = framePipeline.stop(
    stopReason || "DeskPilot paused Windows frame capture because the live session is not active."
  );

  return {
    ...streamState,
    frameState
  };
}

async function persistWindowsRuntimeSessionState({
  signalingService,
  accountId,
  sessionId,
  checks,
  probeNativeInput = probeDefaultWindowsInputCapability,
  streamState,
  previewMessage = null
}) {
  const runtimeState = buildWindowsRuntimeSessionState({
    streamState,
    checks,
    probeNativeInput,
    previewMessage
  });
  const nextStreamState = {
    ...streamState,
    ...runtimeState
  };

  if (typeof signalingService?.updatePersistedSessionState !== "function" || !sessionId || !accountId) {
    return nextStreamState;
  }

  const updated = await signalingService.updatePersistedSessionState({
    accountId,
    sessionId,
    patch: {
      captureState: runtimeState.captureState,
      controlState: runtimeState.controlState,
      qualityLabel: runtimeState.qualityLabel,
      previewMessage: runtimeState.runtimePreviewMessage,
      captureDriver: streamState?.captureCapability?.driver || null,
      controlDriver: runtimeState.inputCapability?.driver || null,
      lastFrameAt: streamState?.frameState?.lastFrame?.capturedAt || null,
      frameSizeBytes: streamState?.frameState?.lastFrame?.sizeBytes || null
    }
  });

  if (!updated?.ok) {
    return nextStreamState;
  }

  return {
    ...nextStreamState,
    session: updated.session || nextStreamState.session,
    syncStatus: updated.syncStatus || nextStreamState.syncStatus
  };
}

function buildWindowsRuntimeSessionState({
  streamState,
  checks,
  probeNativeInput = probeDefaultWindowsInputCapability,
  previewMessage = null
}) {
  const inputCapability = detectWindowsInputCapability({
    checks,
    probeNativeInput
  });
  const captureState = resolveWindowsCaptureState(streamState);
  const controlState = resolveWindowsControlState({
    streamState,
    inputCapability
  });
  const qualityLabel = resolveWindowsQualityLabel({
    streamState,
    captureState,
    controlState
  });

  return {
    inputCapability,
    captureState,
    controlState,
    qualityLabel,
    runtimePreviewMessage: previewMessage || describeWindowsRuntimePreview({
      streamState,
      captureState,
      controlState
    }),
    result: streamState?.result
  };
}

function resolveWindowsCaptureState(streamState) {
  if (streamState?.state === "reconnecting") {
    return "paused";
  }

  if (streamState?.state === "stopped") {
    return "stopped";
  }

  if (streamState?.frameState?.state === "ready") {
    return "live";
  }

  if (streamState?.frameState?.state === "error") {
    return "degraded";
  }

  if (streamState?.captureCapability?.state === "blocked") {
    return "permission_blocked";
  }

  if (streamState?.captureCapability?.state === "unavailable") {
    return "view_only";
  }

  return "starting";
}

function resolveWindowsControlState({
  streamState,
  inputCapability
}) {
  if (streamState?.state === "reconnecting" || streamState?.state === "stopped") {
    return "paused";
  }

  if (inputCapability?.state === "ready") {
    return "control_ready";
  }

  if (inputCapability?.state === "limited") {
    return "keyboard_only";
  }

  if (inputCapability?.state === "blocked") {
    return "permission_blocked";
  }

  return "view_only";
}

function resolveWindowsQualityLabel({
  streamState,
  captureState,
  controlState
}) {
  if (streamState?.state === "reconnecting") {
    return "recovering";
  }

  if (streamState?.state === "stopped") {
    return "stopped";
  }

  if (captureState === "live" && controlState === "control_ready") {
    return "balanced";
  }

  return "limited";
}

function describeWindowsRuntimePreview({
  streamState,
  captureState,
  controlState
}) {
  if (streamState?.state === "reconnecting") {
    return "DeskPilot is reconnecting this Windows session and pausing fresh frames until the host is stable again.";
  }

  if (streamState?.state === "stopped") {
    return "DeskPilot stopped the Windows session and paused live capture and control.";
  }

  if (captureState === "live" && controlState === "control_ready") {
    return "DeskPilot is sharing this Windows host with live frames and active control.";
  }

  if (captureState === "live" && controlState === "keyboard_only") {
    return "DeskPilot is sharing live Windows frames, but control is limited on this host.";
  }

  if (captureState === "permission_blocked") {
    return "DeskPilot opened the Windows session, but live capture still needs screen permission.";
  }

  if (captureState === "view_only") {
    return "DeskPilot opened the Windows session in a view-only state because fuller native capture is unavailable.";
  }

  return streamState?.result?.message || "DeskPilot is preparing the Windows remote session.";
}

function defaultWindowsFrameCapture({
  outputPath
}) {
  const command = commandExists("powershell")
    ? "powershell"
    : commandExists("pwsh")
      ? "pwsh"
      : null;

  if (!command) {
    throw new Error("DeskPilot could not find PowerShell for Windows frame capture.");
  }

  const resolvedOutputPath = outputPath || buildWindowsFrameOutputPath({
    sessionId: "session"
  });
  const script = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bitmap.Save('${resolvedOutputPath.replaceAll("'", "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bitmap.Dispose()
`;

  execFileSync(command, [
    "-NoProfile",
    "-Command",
    script
  ], {
    stdio: "ignore"
  });

  const stats = fs.statSync(resolvedOutputPath);

  return {
    localPath: resolvedOutputPath,
    contentType: "image/png",
    sizeBytes: stats.size,
    width: null,
    height: null,
    source: command
  };
}

function buildWindowsFrameOutputPath({
  sessionId,
  workDir = os.tmpdir()
}) {
  const fileName = `${sanitizeWindowsFrameFileComponent(sessionId)}-latest.png`;
  return path.join(workDir, fileName);
}

function createWindowsFrameId({
  sessionId,
  capturedAt
}) {
  return `${sanitizeWindowsFrameFileComponent(sessionId)}-${sanitizeWindowsFrameFileComponent(capturedAt)}`;
}

function createWindowsFramePipelineState({
  state,
  active,
  captureCapability,
  lastFrame = null,
  error = null,
  result
}) {
  return {
    state,
    active,
    captureCapability,
    lastFrame,
    error,
    result
  };
}

function sanitizeWindowsFrameFileComponent(value) {
  return String(value || "session")
    .replace(/[^a-zA-Z0-9-_]/g, "-");
}

async function summarizeWindowsPeerConnectionMetrics(peerConnection) {
  if (!peerConnection || typeof peerConnection.getStats !== "function") {
    return null;
  }

  const reports = normalizePeerConnectionStats(await peerConnection.getStats());
  let rttMs = null;
  let availableOutgoingBitrateKbps = null;
  let packetLossRatio = null;
  let packetsSent = null;
  let packetsLost = null;

  for (const report of reports) {
    if (report.type === "candidate-pair" && (report.nominated || report.selected || report.state === "succeeded")) {
      if (typeof report.currentRoundTripTime === "number" && Number.isFinite(report.currentRoundTripTime)) {
        rttMs = Math.round(report.currentRoundTripTime * 1000);
      }

      if (typeof report.availableOutgoingBitrate === "number" && Number.isFinite(report.availableOutgoingBitrate)) {
        availableOutgoingBitrateKbps = Math.round(report.availableOutgoingBitrate / 1000);
      }
    }

    if (report.type === "outbound-rtp" && (report.kind === "video" || report.mediaType === "video" || !report.kind)) {
      if (typeof report.packetsSent === "number" && Number.isFinite(report.packetsSent)) {
        packetsSent = report.packetsSent;
      }

      if (typeof report.packetsLost === "number" && Number.isFinite(report.packetsLost)) {
        packetsLost = Math.max(0, report.packetsLost);
      }
    }
  }

  if (Number.isFinite(packetsSent) && Number.isFinite(packetsLost) && packetsSent + packetsLost > 0) {
    packetLossRatio = Math.round((packetsLost / (packetsSent + packetsLost)) * 1000) / 1000;
  }

  if (!Number.isFinite(rttMs) && !Number.isFinite(availableOutgoingBitrateKbps) && !Number.isFinite(packetLossRatio)) {
    return null;
  }

  return {
    rttMs,
    availableOutgoingBitrateKbps,
    packetLossRatio,
    sampledAtMs: Date.now()
  };
}

function normalizePeerConnectionStats(statsReport) {
  if (!statsReport) {
    return [];
  }

  if (typeof statsReport.values === "function") {
    return [...statsReport.values()];
  }

  if (Array.isArray(statsReport)) {
    return statsReport;
  }

  return Object.values(statsReport);
}

function sameTransportProfile(left, right) {
  return JSON.stringify(left || null) === JSON.stringify(right || null);
}

function mergeTransportMetrics(previousMetrics, nextMetrics) {
  const mergedMetrics = {
    ...(previousMetrics && typeof previousMetrics === "object" ? previousMetrics : {}),
    ...(nextMetrics && typeof nextMetrics === "object" ? nextMetrics : {})
  };

  return Object.keys(mergedMetrics).length > 0 ? mergedMetrics : null;
}

function measureInputDelayMs(sentAtMs) {
  return typeof sentAtMs === "number" && Number.isFinite(sentAtMs)
    ? Math.max(0, Date.now() - sentAtMs)
    : null;
}

function commandExists(command) {
  try {
    if (process.platform === "win32") {
      execFileSync("where", [command], {
        stdio: "ignore"
      });
      return true;
    }

    execFileSync("sh", [
      "-lc",
      `command -v ${command} >/dev/null 2>&1`
    ], {
      stdio: "ignore"
    });
    return true;
  } catch (error) {
    return false;
  }
}

export function createWindowsDesktopShellApp(input = {}) {
  const stage = resolveWindowsDesktopShellStage(input);
  const background = normalizeWindowsDesktopBackground(input.background);

  return {
    appId: "deskpilot.desktop.windows",
    platform: "windows",
    stage,
    window: {
      title: "DeskPilot for Windows",
      width: 1120,
      height: 780,
      minWidth: 920,
      minHeight: 680
    },
    tray: {
      supported: true,
      label: background.label,
      restoreAction: "open_main_window"
    },
    launch: {
      closeBehavior: background.closeBehavior,
      startHidden: background.startHidden
    },
    html: renderWindowsDesktopShellApp({
      ...input,
      stage,
      background
    })
  };
}

export function renderWindowsDesktopShellApp(input = {}) {
  const stage = resolveWindowsDesktopShellStage(input);
  const background = normalizeWindowsDesktopBackground(input.background);
  const sections = {
    welcome: renderWindowsDesktopWelcomeScreen(input),
    auth: renderWindowsDesktopAuthFlow(input),
    onboarding: renderWindowsDesktopOnboardingWizard(input),
    permissions: renderWindowsDesktopPermissionGuide(input),
    ready: renderWindowsDesktopReadyState(input),
    background: renderWindowsDesktopBackgroundMode({
      ...input,
      background
    })
  };

  return renderWindowsDesktopShellFrame({
    stage,
    title: "DeskPilot for Windows",
    intro: "A thin product shell around the existing Windows host runtime, ready for a later Electron wrapper without rewriting the host.",
    primarySection: sections[stage] || sections.welcome,
    secondarySections: [
      renderWindowsDesktopSummaryCard({
        account: input.account,
        device: input.device,
        registration: input.registration,
        presence: input.presence,
        streamState: input.streamState
      }),
      stage === "background"
        ? ""
        : renderWindowsDesktopBackgroundMode({
            background,
            compact: true
          })
    ]
  });
}

export function renderWindowsDesktopWelcomeScreen({
  account = null,
  device = null
} = {}) {
  return renderWindowsDesktopCard({
    eyebrow: "Welcome",
    title: "Set up this PC once, then let DeskPilot keep it ready",
    message: "DeskPilot keeps Windows hosting, reconnect status, and remote-help setup readable in one quiet shell instead of scattered host diagnostics.",
    body: renderWindowsDesktopList([
      hasWindowsDesktopLinkedAccount(account)
        ? `Account linked: ${account.label || account.displayName || account.email || account.accountId}`
        : "Link your DeskPilot account to this Windows PC.",
      device?.label
        ? `Current device name: ${device.label}`
        : "Give this PC a clear name so it is easy to spot later.",
      "Review capture and control readiness, then let DeskPilot keep running in the system tray."
    ]) + renderWindowsDesktopActions([
      "Connect account",
      "Name this PC",
      "Review permissions"
    ])
  });
}

export function renderWindowsDesktopAuthFlow({
  auth = {},
  account = null
} = {}) {
  const authState = evaluateWindowsDesktopAuthFlow({
    auth,
    account
  });

  return renderWindowsDesktopCard({
    eyebrow: "Account",
    title: authState.title,
    message: authState.message,
    body: renderWindowsDesktopList([
      `Email: ${authState.email || "Add the DeskPilot account email for this PC."}`,
      `Link code: ${authState.linkCode || "Paste the short link code from the DeskPilot web app."}`,
      authState.modeLabel,
      "If account access needs another try, finish password reset or sign-in in the web app, then return here."
    ]) + renderWindowsDesktopActions([
      authState.primaryAction,
      "Use web sign-in instead",
      "Need a reset link?"
    ])
  });
}

export function renderWindowsDesktopOnboardingWizard({
  account = null,
  auth = {},
  onboarding = {},
  device = null,
  checks = {},
  background = {},
  platform = process.platform
} = {}) {
  const deviceName = onboarding.deviceName || device?.label || "This PC";
  const captureCapability = detectWindowsCaptureCapability({
    checks,
    platform
  });
  const inputCapability = detectWindowsInputCapability({
    checks,
    platform
  });
  const steps = [
    {
      label: "Connect your DeskPilot account",
      value: hasWindowsDesktopLinkedAccount(account) || auth?.state === "signed_in" ? "Done" : "Still needed"
    },
    {
      label: "Name this PC",
      value: deviceName ? `Ready as ${deviceName}` : "Choose a clear device name"
    },
    {
      label: "Review Windows readiness",
      value: captureCapability.ok && inputCapability.ok ? "Ready" : "Needs review"
    },
    {
      label: "Keep DeskPilot available",
      value: normalizeWindowsDesktopBackground(background).enabled ? "Runs in the background" : "Will quit when you close it"
    }
  ];
  const completedSteps = steps.filter((step) => /done|ready|runs/i.test(step.value)).length;

  return renderWindowsDesktopCard({
    eyebrow: "Setup",
    title: "A short setup path gets this PC ready",
    message: `DeskPilot is using a short four-step setup. ${completedSteps} of ${steps.length} steps already look ready.`,
    body: renderWindowsDesktopList(steps.map((step) => `${step.label}: ${step.value}`)) + renderWindowsDesktopActions([
      "Continue setup",
      "Rename this PC",
      "Open readiness guide"
    ])
  });
}

export function renderWindowsDesktopPermissionGuide({
  checks = {},
  platform = process.platform,
  account = null,
  device = null
} = {}) {
  const captureCapability = detectWindowsCaptureCapability({
    checks,
    platform
  });
  const inputCapability = detectWindowsInputCapability({
    checks,
    platform
  });
  const guideResult = captureCapability.ok && inputCapability.ok
    ? createPlainEnglishResult({
        kind: "success",
        title: "Windows sharing and control look ready",
        message: "DeskPilot can see a practical path for live capture and remote input on this Windows host.",
        nextStep: "Keep the PC online and move to the ready state when you are comfortable."
      })
    : createPlainEnglishResult({
        kind: "info",
        title: "Windows readiness still needs a quick review",
        message: "DeskPilot is keeping the next permission or prerequisite step visible before the host is treated as fully ready.",
        nextStep: "Finish the missing Windows setup step, then check this guide again."
      });

  return renderWindowsDesktopCard({
    eyebrow: "Permissions",
    title: device?.label ? `Review readiness for ${device.label}` : "Review Windows readiness",
    message: guideResult.message,
    body: renderWindowsDesktopList([
      `Account: ${account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"}`,
      `Screen capture: ${captureCapability.result.title}`,
      `Remote input: ${inputCapability.result.title}`,
      "Full access is on by default for the signed-in owner, and DeskPilot still makes every missing Windows prerequisite visible before live help begins."
    ]) + renderWindowsDesktopActions([
      "Open Windows settings",
      "Retry readiness check",
      "Continue when ready"
    ])
  });
}

export function renderWindowsDesktopReadyState({
  account = null,
  device = null,
  registration = null,
  presence = null,
  streamState = null,
  checks = {},
  platform = process.platform
} = {}) {
  const readyResult = buildWindowsDesktopReadyResult({
    account,
    device,
    registration,
    presence,
    streamState,
    checks,
    platform
  });
  const resolvedDevice = presence?.device || registration?.device || device || null;

  return renderWindowsDesktopCard({
    eyebrow: "Ready",
    title: readyResult.title,
    message: readyResult.message,
    body: renderWindowsDesktopList([
      `Account: ${account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"}`,
      `PC: ${resolvedDevice?.label || "Waiting for device name"}`,
      `Host status: ${describeWindowsDesktopHostState(presence?.status || registration?.status || resolvedDevice?.status)}`,
      `Live session: ${resolveWindowsDesktopSessionSummary(streamState)}`,
      readyResult.nextStep || "DeskPilot will keep this PC ready in the background."
    ]) + renderWindowsDesktopActions([
      "Open status",
      "View readiness",
      "Run in background"
    ])
  });
}

export function renderWindowsDesktopBackgroundMode({
  background = {},
  compact = false
} = {}) {
  const resolvedBackground = normalizeWindowsDesktopBackground(background);

  return renderWindowsDesktopCard({
    eyebrow: compact ? "Background" : "System tray",
    title: compact ? "Background mode stays visible" : "DeskPilot can stay ready from the system tray",
    message: resolvedBackground.enabled
      ? "Closing the main window can hide DeskPilot instead of making the Windows host feel like it disappeared."
      : "DeskPilot can still quit fully when you want a one-shot host session on this PC.",
    body: renderWindowsDesktopList([
      `Close behavior: ${resolvedBackground.closeBehavior === "hide_to_background" ? "Hide to the system tray and keep the host ready." : "Quit the app completely."}`,
      `Restore path: ${resolvedBackground.restoreHint}`,
      `Tray label: ${resolvedBackground.label}`
    ]) + (compact ? "" : renderWindowsDesktopActions([
      "Keep running in background",
      "Open DeskPilot again"
    ]))
  });
}

function resolveWindowsDesktopShellStage({
  stage = null,
  account = null,
  auth = {},
  device = null,
  checks = {},
  background = {},
  platform = process.platform
} = {}) {
  if (stage) {
    return stage;
  }

  if (!hasWindowsDesktopLinkedAccount(account) && auth?.state !== "signed_in") {
    return "welcome";
  }

  if (!device?.label) {
    return "onboarding";
  }

  const captureCapability = detectWindowsCaptureCapability({
    checks,
    platform
  });
  const inputCapability = detectWindowsInputCapability({
    checks,
    platform
  });

  if (!captureCapability.ok || !inputCapability.ok) {
    return "permissions";
  }

  if (normalizeWindowsDesktopBackground(background).previewOnly) {
    return "background";
  }

  return "ready";
}

function renderWindowsDesktopShellFrame({
  stage,
  title,
  intro,
  primarySection,
  secondarySections = []
}) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;background:#f4efe7;color:#1d2530;font-family:'Segoe UI',Arial,sans-serif;">
    <main data-app="deskpilot-windows-product-shell" data-stage="${escapeHtml(stage)}" style="max-width:1140px;margin:0 auto;padding:32px 20px 48px;">
      <section style="background:#132033;color:#f7fafc;border-radius:28px;padding:28px 28px 24px;box-shadow:0 20px 48px rgba(19,32,51,0.18);">
        <p style="margin:0 0 10px;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;opacity:0.72;">DeskPilot for Windows</p>
        <h1 style="margin:0;font-size:36px;line-height:1.1;">${escapeHtml(title)}</h1>
        <p style="margin:12px 0 0;max-width:720px;font-size:16px;line-height:1.6;color:rgba(247,250,252,0.82);">${escapeHtml(intro)}</p>
        ${renderWindowsDesktopStageStrip(stage)}
      </section>
      <section style="display:grid;grid-template-columns:minmax(0,1.7fr) minmax(280px,0.9fr);gap:20px;margin-top:20px;">
        <div style="display:flex;flex-direction:column;gap:20px;">${primarySection}</div>
        <aside style="display:flex;flex-direction:column;gap:20px;">${secondarySections.filter(Boolean).join("")}</aside>
      </section>
    </main>
  </body>
</html>`;
}

function renderWindowsDesktopStageStrip(currentStage) {
  const steps = [
    ["welcome", "Welcome"],
    ["auth", "Account"],
    ["onboarding", "Setup"],
    ["permissions", "Permissions"],
    ["ready", "Ready"],
    ["background", "Background"]
  ];

  return `
    <ol style="list-style:none;display:flex;flex-wrap:wrap;gap:10px;margin:22px 0 0;padding:0;">
      ${steps.map(([id, label]) => `
        <li style="padding:10px 14px;border-radius:999px;background:${id === currentStage ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.08)"};font-size:13px;letter-spacing:0.02em;">
          ${escapeHtml(label)}
        </li>
      `).join("")}
    </ol>
  `;
}

function renderWindowsDesktopCard({
  eyebrow,
  title,
  message,
  body = ""
}) {
  return `
    <section style="background:#fff;border-radius:24px;padding:24px;box-shadow:0 18px 40px rgba(27,39,54,0.08);border:1px solid rgba(19,32,51,0.08);">
      <p style="margin:0 0 10px;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#6c7b8a;">${escapeHtml(eyebrow)}</p>
      <h2 style="margin:0;font-size:28px;line-height:1.2;color:#132033;">${escapeHtml(title)}</h2>
      <p style="margin:12px 0 0;font-size:15px;line-height:1.7;color:#425466;">${escapeHtml(message)}</p>
      <div style="margin-top:18px;">${body}</div>
    </section>
  `.trim();
}

function renderWindowsDesktopList(items) {
  return `
    <ul style="margin:0;padding-left:18px;display:grid;gap:10px;color:#425466;line-height:1.6;">
      ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
    </ul>
  `;
}

function renderWindowsDesktopActions(actions) {
  return `
    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:18px;">
      ${actions.map((label, index) => `
        <button
          type="button"
          style="border:${index === 0 ? "none" : "1px solid rgba(19,32,51,0.12)"};background:${index === 0 ? "#132033" : "#f7f2ea"};color:${index === 0 ? "#fff" : "#132033"};padding:12px 16px;border-radius:999px;font:inherit;font-weight:600;"
        >${escapeHtml(label)}</button>
      `).join("")}
    </div>
  `;
}

function renderWindowsDesktopSummaryCard({
  account = null,
  device = null,
  registration = null,
  presence = null,
  streamState = null
}) {
  const resolvedDevice = presence?.device || registration?.device || device || null;

  return renderWindowsDesktopCard({
    eyebrow: "Status",
    title: "What DeskPilot sees on this PC",
    message: "This stays visible during setup so a non-technical user can tell whether the Windows host is linked, safe, and ready.",
    body: renderWindowsDesktopList([
      `Account: ${account?.label || account?.displayName || account?.email || account?.accountId || "Not linked yet"}`,
      `Device: ${resolvedDevice?.label || "Still needs a name"}`,
      `Host: ${describeWindowsDesktopHostState(presence?.status || registration?.status || resolvedDevice?.status)}`,
      `Session: ${resolveWindowsDesktopSessionSummary(streamState)}`,
      `Background: ${normalizeWindowsDesktopBackground({}).label}`
    ])
  });
}

function evaluateWindowsDesktopAuthFlow({
  auth = {},
  account = null
}) {
  const email = String(auth.email || account?.email || "").trim();
  const linkCode = String(auth.linkCode || "").trim();
  const mode = auth.mode || "link_code";

  if (hasWindowsDesktopLinkedAccount(account) || auth.state === "signed_in") {
    return {
      title: "This PC is linked to your DeskPilot account",
      message: "DeskPilot can hand this signed-in account to the existing Windows host runtime without exposing lower-level host setup.",
      email,
      linkCode,
      modeLabel: "Account link is complete.",
      primaryAction: "Continue to setup"
    };
  }

  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return {
      title: "Add a valid DeskPilot account email",
      message: "DeskPilot needs a real account email before this Windows PC can be linked safely.",
      email,
      linkCode,
      modeLabel: "Use the same email you use in the DeskPilot web app.",
      primaryAction: "Fix email"
    };
  }

  if (mode === "link_code" && linkCode && !/^[A-Z0-9-]{6,}$/i.test(linkCode)) {
    return {
      title: "That account link code looks incomplete",
      message: "Use the short DeskPilot link code from the web app so this PC joins the right account.",
      email,
      linkCode,
      modeLabel: "Link code is the simplest way to connect this Windows host without a full native auth stack yet.",
      primaryAction: "Fix link code"
    };
  }

  return {
    title: "Link this PC to your DeskPilot account",
    message: "Use a short account-link flow now, then let the existing Windows runtime keep presence, capture, and session state in sync.",
    email,
    linkCode,
    modeLabel: mode === "email_sign_in"
      ? "Email sign-in can hand off to a later native desktop auth window."
      : "Link code keeps setup short and reliable for the current desktop shell.",
    primaryAction: mode === "email_sign_in" ? "Continue with email" : "Link this PC"
  };
}

function buildWindowsDesktopReadyResult({
  account = null,
  device = null,
  registration = null,
  presence = null,
  streamState = null,
  checks = {},
  platform = process.platform
}) {
  const resolvedDevice = presence?.device || registration?.device || device || null;
  const captureCapability = detectWindowsCaptureCapability({
    checks,
    platform
  });
  const inputCapability = detectWindowsInputCapability({
    checks,
    platform
  });
  const hostStatus = presence?.status || registration?.status || resolvedDevice?.status || "waiting";

  if (!hasWindowsDesktopLinkedAccount(account)) {
    return createPlainEnglishResult({
      kind: "info",
      title: "DeskPilot still needs the account link",
      message: "This PC is not fully ready until it is linked to the DeskPilot account that owns the host session.",
      nextStep: "Finish the account link, then return to the ready screen."
    });
  }

  if (hostStatus === "retrying" || hostStatus === "connecting") {
    return createPlainEnglishResult({
      kind: "info",
      title: "DeskPilot is reconnecting this PC",
      message: "The host is still recoverable, but DeskPilot is waiting for the next clean heartbeat before it marks this PC fully ready.",
      nextStep: "Keep this PC open and online while DeskPilot reconnects in the background."
    });
  }

  if (hostStatus === "needs_attention") {
    return createPlainEnglishResult({
      kind: "warning",
      title: "DeskPilot needs one more check",
      message: "This PC is linked, but the last saved host state says it still needs attention before another live help session starts.",
      nextStep: "Open the host window, let the heartbeat refresh, then check the ready state again."
    });
  }

  if (!captureCapability.ok || !inputCapability.ok) {
    return createPlainEnglishResult({
      kind: "warning",
      title: "DeskPilot is nearly ready",
      message: "This PC is linked and named, but capture or control still needs one more Windows setup step before the host is fully ready.",
      nextStep: "Finish the Windows readiness guide, then come back here for the final ready check."
    });
  }

  return createPlainEnglishResult({
    kind: "success",
    title: "DeskPilot is ready on this PC",
    message: streamState?.state === "active"
      ? "This PC is linked, named, capture-ready, and already holding a live session."
      : "This PC is linked, named, and ready to stay online for future help sessions.",
    nextStep: "You can close the main window and let DeskPilot keep running in the background."
  });
}

function resolveWindowsDesktopSessionSummary(streamState) {
  if (!streamState) {
    return "No live session yet";
  }

  switch (streamState.state) {
    case "active":
      return "Live session is active";
    case "reconnecting":
      return "Session is reconnecting";
    case "stopped":
      return "No live session is active";
    default:
      return "Waiting for the next session";
  }
}

function hasWindowsDesktopLinkedAccount(account) {
  return Boolean(account?.accountId || account?.email || account?.label);
}

function normalizeWindowsDesktopBackground(background = {}) {
  const enabled = background.enabled !== false;
  return {
    enabled,
    startHidden: background.startHidden === true,
    closeBehavior: enabled ? "hide_to_background" : "quit",
    previewOnly: background.previewOnly === true,
    label: enabled
      ? "DeskPilot stays available from the system tray"
      : "DeskPilot quits when the main window closes",
    restoreHint: enabled
      ? "Use the system tray icon to reopen DeskPilot whenever you need the full app again."
      : "Open DeskPilot again from the Start menu when you need to bring the host back."
  };
}

function describeWindowsDesktopHostState(status) {
  switch (status) {
    case "registered":
      return "ready and saved";
    case "refreshed":
    case "heartbeat":
    case "online":
      return "online and ready";
    case "retrying":
    case "connecting":
      return "reconnecting";
    case "needs_attention":
      return "needs attention";
    case "blocked":
      return "access blocked";
    case "duplicate":
      return "linked to another account";
    default:
      return "waiting to start";
  }
}
