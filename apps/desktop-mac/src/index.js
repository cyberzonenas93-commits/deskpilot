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
  remoteControlActions,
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
import {
  evaluateFileBrowserPath,
  evaluatePermissions,
  permissionCapabilities
} from "../../../packages/permissions-engine/src/index.js";
import { createPlainEnglishResult, isTerminalSessionStatus } from "../../../packages/shared-types/src/index.js";
import {
  mapSyncFailure,
  upsertFirestoreDevice,
  writeFirestoreUpload
} from "../../../packages/sync-engine/src/index.js";
import { createSignalingService } from "../../../services/signaling/src/index.js";

export function renderMacHostShell({
  state = "first_launch",
  account = null,
  device = null
} = {}) {
  switch (state) {
    case "first_launch":
      return renderMacShellFrame({
        eyebrow: "DeskPilot Host",
        title: "This Mac is ready to become a DeskPilot host",
        intro: "Start by signing this Mac into the same DeskPilot account that owns your devices and sessions.",
        status: createPlainEnglishResult({
          kind: "info",
          title: "First launch is ready",
          message: "DeskPilot has opened the host shell and is waiting for account sign-in.",
          nextStep: "Sign in to register this Mac and unlock permissions and streaming setup."
        }),
        rows: [
          {
            label: "Account",
            value: "Not signed in yet"
          },
          {
            label: "Device",
            value: "Mac host is waiting for registration"
          },
          {
            label: "Ready for next task",
            value: "Registration, permissions, and streaming can plug into this shell next."
          }
        ],
        footer: `Protocol v${protocolVersion} is loaded for future host registration.`
      });
    case "signed_in":
      return renderMacShellFrame({
        eyebrow: "DeskPilot Host",
        title: device?.label || "DeskPilot Mac host",
        intro: "This Mac is signed in and ready for the next host setup steps.",
        status: createPlainEnglishResult({
          kind: "success",
          title: "Host shell is signed in",
          message: "DeskPilot knows which account and device this Mac belongs to.",
          nextStep: "Continue with registration, permissions, or streaming setup."
        }),
        rows: [
          {
            label: "Account",
            value: account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"
          },
          {
            label: "Device",
            value: `${device?.label || "Mac host"} (${device?.deviceId || "device id pending"})`
          },
          {
            label: "Host status",
            value: device?.status || "ready for setup"
          }
        ],
        footer: `Protocol v${protocolVersion} and owner-scoped host setup are ready.`
      });
    default:
      throw new Error(`Unsupported mac host shell state: ${state}`);
  }
}

export function createMacHostBootEnvelope({
  accountId,
  deviceId,
  messageId = "mac-host-boot",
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
      summary: "Mac host booted and is ready to register with DeskPilot.",
      args: {
        platform: "mac",
        hostState: "shell_ready"
      }
    }
  });
}

export async function registerMacHost({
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
      status: "conflict",
      device: existingDevice,
      syncSnapshot: snapshot,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "This Mac belongs to a different account",
        message: "DeskPilot will not register a host into a different signed-in account.",
        nextStep: "Sign in with the correct DeskPilot account and try again."
      })
    };
  }

  if (networkState !== "online") {
    return {
      status: "retrying",
      device: existingDevice,
      syncSnapshot: syncEngine.noteRetry(
        "DeskPilot will retry Mac host registration when this Mac is back online."
      ),
      result: createPlainEnglishResult({
        kind: "info",
        title: "Host registration will retry",
        message: "DeskPilot could not reach the account right now, so this Mac will retry registration automatically.",
        nextStep: "Keep this Mac signed in and online, then check again in a moment."
      })
    };
  }

  const timestamp = now();
  const device = {
    deviceId,
    ownerUid: accountId,
    platform: "mac",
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
      status: resolveMacRegistrationFailureStatus(result),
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
      title: wasRefresh ? "Host registration was refreshed" : "Host registration is complete",
      message: wasRefresh
        ? "DeskPilot refreshed this Mac host in the signed-in account device list."
        : "DeskPilot added this Mac host to the signed-in account device list.",
      nextStep: "Continue to permissions or streaming setup when you are ready."
    })
  };
}

export async function syncMacHostPresence({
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
      status: "conflict",
      device: existingDevice,
      syncSnapshot: snapshot,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "This Mac belongs to a different account",
        message: "DeskPilot will not update a host presence record inside a different signed-in account.",
        nextStep: "Sign in with the correct DeskPilot account and try again."
      })
    };
  }

  if (networkState !== "online") {
    return buildMacPresenceRetry({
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
    platform: "mac",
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
      status: resolveMacRegistrationFailureStatus(result),
      device,
      syncSnapshot: syncEngine.noteFailure(error),
      result
    };
  }

  const syncSnapshot = syncEngine.upsertLocalDevice(device);

  return {
    status: resolveMacPresenceStatus({
      lifecycle,
      existingDevice
    }),
    device,
    syncSnapshot,
    result: createPlainEnglishResult({
      kind: "success",
      title: resolveMacPresenceTitle({
        lifecycle,
        existingDevice
      }),
      message: resolveMacPresenceMessage({
        lifecycle,
        existingDevice
      }),
      nextStep: lifecycle === "heartbeat"
        ? "Keep this Mac open while DeskPilot keeps the device status fresh for the signed-in account."
        : "Continue to permissions or streaming setup when you are ready."
    })
  };
}

export function createMacHostPresenceRuntime({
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
    lastPresence = await syncMacHostPresence({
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
    lastPresence = await syncMacHostPresence({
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
    lastPresence = buildMacPresenceRetry({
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
    lastPresence = buildMacPersistedPresenceState({
      syncEngine,
      device
    });

    return lastPresence;
  }
}

export function renderMacHostRegistration({
  account = null,
  registration
}) {
  return renderMacShellFrame({
    eyebrow: "DeskPilot Host",
    title: registration?.device?.label || "Mac host registration",
    intro: "This screen keeps Mac host registration simple, signed-in, and account-scoped.",
    status: registration?.result || createPlainEnglishResult({
      kind: "info",
      title: "Registration is waiting to start",
      message: "DeskPilot has not tried to register this Mac yet.",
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
            : "Mac host details are still loading"
      },
      {
        label: "Registration state",
        value: humanizeRegistrationStatus(registration?.status)
      }
    ],
    footer: "Device records stay owner-scoped so later permissions and streaming work stay tied to the correct account."
  });
}

export function checkMacHostPermissions({
  checks = {}
} = {}) {
  const evaluation = evaluatePermissions({
    platform: "mac",
    checks
  });

  return {
    ...evaluation,
    result: createPlainEnglishResult({
      kind: evaluation.notice.kind,
      title: evaluation.notice.title,
      message: evaluation.notice.message,
      nextStep: evaluation.fullAccessEnabledByDefault
        ? `${evaluation.notice.nextStep} Full access is on by default for the owner.`
        : evaluation.notice.nextStep
    })
  };
}

export function renderMacPermissionsCheck({
  account = null,
  device = null,
  checks = {}
} = {}) {
  const permissionCheck = checkMacHostPermissions({ checks });

  return renderMacShellFrame({
    eyebrow: "DeskPilot Host",
    title: device?.label || "Mac permissions",
    intro: "DeskPilot keeps the Mac permission state readable before live help starts.",
    status: permissionCheck.result,
    rows: [
      {
        label: "Account",
        value: account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"
      },
      {
        label: "Device",
        value: device?.label || device?.deviceId || "Mac host"
      },
      ...permissionCapabilities.map((capability) => ({
        label: humanizeCapabilityName(capability),
        value: humanizeCapabilityState(permissionCheck.capabilities[capability])
      }))
    ],
    footer: "Full access is on by default for the owner, and any missing access stays visible here before remote help begins."
  });
}

export function detectMacCaptureCapability({
  checks = {},
  platform = process.platform,
  probeNativeCapture = probeDefaultMacCaptureCapability
} = {}) {
  const permissionCheck = checkMacHostPermissions({ checks });

  if (permissionCheck.capabilities.screen !== "allowed") {
    return {
      state: "blocked",
      ok: false,
      driver: null,
      displayCapture: false,
      windowCapture: false,
      frameFormat: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Native capture still needs permission",
        message: "DeskPilot cannot start native Mac capture until screen capture permission is allowed.",
        nextStep: "Open the Mac permissions screen, allow screen capture, and try again."
      })
    };
  }

  if (platform !== "darwin") {
    return {
      state: "unavailable",
      ok: false,
      driver: null,
      displayCapture: false,
      windowCapture: false,
      frameFormat: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Native Mac capture is unavailable here",
        message: "DeskPilot did not detect a macOS runtime, so native Mac capture cannot start on this host.",
        nextStep: "Run this host on macOS when you need native screen capture."
      })
    };
  }

  let nativeCapability;

  try {
    nativeCapability = probeNativeCapture();
  } catch (error) {
    return {
      state: "unavailable",
      ok: false,
      driver: null,
      displayCapture: false,
      windowCapture: false,
      frameFormat: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Native Mac capture needs another try",
        message: "DeskPilot could not confirm the local Mac capture toolchain right now.",
        nextStep: "Retry the Mac capture check in a moment."
      }),
      error
    };
  }

  if (!nativeCapability?.available) {
    return {
      state: "unavailable",
      ok: false,
      driver: nativeCapability?.driver || null,
      displayCapture: false,
      windowCapture: false,
      frameFormat: nativeCapability?.frameFormat || null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Native Mac capture is not ready on this host",
        message: nativeCapability?.message || "DeskPilot could not find the built-in Mac capture path on this host.",
        nextStep: "Keep using the DeskPilot session shell, or restore the missing Mac capture tool and try again."
      })
    };
  }

  return {
    state: "ready",
    ok: true,
    driver: nativeCapability.driver || "screencapture",
    displayCapture: nativeCapability.displayCapture !== false,
    windowCapture: nativeCapability.windowCapture !== false,
    frameFormat: nativeCapability.frameFormat || "jpeg",
    result: createPlainEnglishResult({
      kind: "success",
      title: "Native Mac capture is ready",
      message: "DeskPilot can use the built-in Mac capture path for live screen frames on this host.",
      nextStep: "Start or recover a live session when you are ready to stream this Mac."
    })
  };
}

export async function captureMacSessionFrame({
  sessionId,
  outputPath = null,
  now = () => new Date().toISOString(),
  captureFrame = defaultMacFrameCapture
} = {}) {
  if (!sessionId) {
    throw new Error("DeskPilot needs a session id before it can capture a Mac frame.");
  }

  const capturedAt = now();
  const resolvedOutputPath = outputPath || buildMacFrameOutputPath({
    sessionId
  });
  const nativeFrame = await captureFrame({
    sessionId,
    capturedAt,
    outputPath: resolvedOutputPath
  });

  return {
    frameId: nativeFrame.frameId || createMacFrameId({
      sessionId,
      capturedAt
    }),
    sessionId,
    capturedAt,
    localPath: nativeFrame.localPath || resolvedOutputPath,
    contentType: nativeFrame.contentType || "image/jpeg",
    sizeBytes: Number.isFinite(nativeFrame.sizeBytes) ? nativeFrame.sizeBytes : 0,
    width: numberOrNull(nativeFrame.width),
    height: numberOrNull(nativeFrame.height),
    source: nativeFrame.source || "screencapture"
  };
}

export function createMacSessionFramePipeline({
  sessionId,
  checks = {},
  captureCapability = null,
  probeNativeCapture = probeDefaultMacCaptureCapability,
  captureFrame = defaultMacFrameCapture,
  outputPath = null,
  now = () => new Date().toISOString()
}) {
  const resolvedCaptureCapability = captureCapability || detectMacCaptureCapability({
    checks,
    probeNativeCapture
  });
  let lastFrameState = createMacFramePipelineState({
    state: resolvedCaptureCapability.state === "ready" ? "idle" : resolvedCaptureCapability.state,
    active: false,
    captureCapability: resolvedCaptureCapability,
    lastFrame: null,
    result: resolvedCaptureCapability.result
  });

  return {
    getState,
    start,
    capture,
    stop
  };

  function getState() {
    return lastFrameState;
  }

  async function start() {
    if (!resolvedCaptureCapability.ok) {
      lastFrameState = createMacFramePipelineState({
        state: resolvedCaptureCapability.state,
        active: false,
        captureCapability: resolvedCaptureCapability,
        lastFrame: lastFrameState.lastFrame,
        result: resolvedCaptureCapability.result
      });
      return lastFrameState;
    }

    return capture();
  }

  async function capture() {
    if (!resolvedCaptureCapability.ok) {
      return start();
    }

    try {
      const frame = await captureMacSessionFrame({
        sessionId,
        outputPath,
        now,
        captureFrame
      });

      lastFrameState = createMacFramePipelineState({
        state: "ready",
        active: true,
        captureCapability: resolvedCaptureCapability,
        lastFrame: frame,
        result: createPlainEnglishResult({
          kind: "success",
          title: "Mac frame is ready",
          message: "DeskPilot captured a fresh Mac frame for this live session.",
          nextStep: "Keep the session open while DeskPilot refreshes the next frame when needed."
        })
      });
    } catch (error) {
      lastFrameState = createMacFramePipelineState({
        state: "error",
        active: true,
        captureCapability: resolvedCaptureCapability,
        lastFrame: lastFrameState.lastFrame,
        result: createPlainEnglishResult({
          kind: "warning",
          title: "Mac frame capture needs another try",
          message: "DeskPilot could not capture a fresh Mac frame for this session.",
          nextStep: "Retry the stream or check the Mac capture permission and availability."
        }),
        error
      });
    }

    return lastFrameState;
  }

  function stop(reason = "DeskPilot stopped the Mac frame pipeline for this session.") {
    lastFrameState = createMacFramePipelineState({
      state: "stopped",
      active: false,
      captureCapability: resolvedCaptureCapability,
      lastFrame: lastFrameState.lastFrame,
      result: createPlainEnglishResult({
        kind: "info",
        title: "Mac frame pipeline stopped",
        message: reason,
        nextStep: "Start the session again when you need a fresh live frame."
      })
    });

    return lastFrameState;
  }
}

export async function startMacScreenStream({
  signalingService = createSignalingService(),
  presenceRuntime = null,
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  checks = {},
  captureCapability = null,
  probeNativeCapture = probeDefaultMacCaptureCapability
}) {
  const resolvedCaptureCapability = captureCapability || detectMacCaptureCapability({
    checks,
    probeNativeCapture
  });
  const response = await callMacPersistedSignal({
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

  return normalizeMacStreamState(
    "active",
    response,
    presence,
    resolvedCaptureCapability
  );
}

export async function stopMacScreenStream({
  signalingService = createSignalingService(),
  presenceRuntime = null,
  authenticatedAccountId,
  accountId,
  sessionId,
  checks = {},
  captureCapability = null,
  probeNativeCapture = probeDefaultMacCaptureCapability
}) {
  const resolvedCaptureCapability = captureCapability || detectMacCaptureCapability({
    checks,
    probeNativeCapture
  });
  const response = await callMacPersistedSignal({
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

  return normalizeMacStreamState(
    "stopped",
    response,
    presence,
    resolvedCaptureCapability
  );
}

export async function handleMacStreamDisconnect({
  signalingService = createSignalingService(),
  presenceRuntime = null,
  accountId,
  sessionId,
  checks = {},
  captureCapability = null,
  probeNativeCapture = probeDefaultMacCaptureCapability
}) {
  const resolvedCaptureCapability = captureCapability || detectMacCaptureCapability({
    checks,
    probeNativeCapture
  });
  const response = await callMacPersistedSignal({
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

  return normalizeMacStreamState(
    "reconnecting",
    response,
    presence,
    resolvedCaptureCapability
  );
}

export function createMacLiveSessionRuntime({
  signalingService = createSignalingService(),
  presenceRuntime = null,
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  checks = {},
  probeNativeCapture = probeDefaultMacCaptureCapability,
  probeNativeInput = probeDefaultMacInputCapability,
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
    const recoveredState = await recoverPersistedMacStream({
      signalingService,
      presenceRuntime,
      accountId,
      deviceId,
      sessionId
    });

    if (recoveredState) {
      lastStreamState = recoveredState;
      return lastStreamState;
    }

    lastStreamState = await startMacScreenStream({
      signalingService,
      presenceRuntime,
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId,
      checks,
      probeNativeCapture
    });
    lastStreamState = await attachMacFramePipelineState({
      streamState: lastStreamState,
      framePipeline
    });
    lastStreamState = await persistMacRuntimeSessionState({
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
    const recoveredState = await recoverPersistedMacStream({
      signalingService,
      presenceRuntime,
      accountId,
      deviceId,
      sessionId
    });

    lastStreamState = await attachMacFramePipelineState({
      streamState: recoveredState || createMacMissingRecoveryState(),
      framePipeline
    });
    lastStreamState = await persistMacRuntimeSessionState({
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
    lastStreamState = await handleMacStreamDisconnect({
      signalingService,
      presenceRuntime,
      accountId,
      sessionId,
      checks,
      probeNativeCapture
    });
    lastStreamState = await attachMacFramePipelineState({
      streamState: lastStreamState,
      framePipeline,
      stopReason: "DeskPilot paused fresh Mac frames while the session reconnects."
    });
    lastStreamState = await persistMacRuntimeSessionState({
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
    lastStreamState = await startMacScreenStream({
      signalingService,
      presenceRuntime,
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId,
      checks,
      probeNativeCapture
    });
    lastStreamState = await attachMacFramePipelineState({
      streamState: lastStreamState,
      framePipeline
    });
    lastStreamState = await persistMacRuntimeSessionState({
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
        title: stoppedState.ok ? "Mac host disconnected the session for safety" : stoppedState.result.title,
        message: stoppedState.ok
          ? "DeskPilot closed the Mac session and cleared the live control path so the host can recover safely."
          : stoppedState.result.message,
        nextStep: stoppedState.ok
          ? "Start a fresh Mac session when you are ready."
          : stoppedState.result.nextStep
      })
    };
    lastStreamState = await persistMacRuntimeSessionState({
      signalingService,
      accountId,
      sessionId,
      checks,
      probeNativeInput,
      streamState: lastStreamState,
      previewMessage: "DeskPilot closed the Mac session and paused live capture and control so the host can recover safely."
    });

    return lastStreamState;
  }

  async function stop() {
    lastStreamState = await stopMacScreenStream({
      signalingService,
      presenceRuntime,
      authenticatedAccountId,
      accountId,
      sessionId,
      checks,
      probeNativeCapture
    });
    lastStreamState = await attachMacFramePipelineState({
      streamState: lastStreamState,
      framePipeline,
      stopReason: "DeskPilot stopped the Mac frame pipeline because the session ended."
    });
    lastStreamState = await persistMacRuntimeSessionState({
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

export function createMacRealtimeTransportRuntime({
  transportOrigin,
  signalingService = createSignalingService(),
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  checks = {},
  qualityMode = "balanced",
  probeNativeCapture = probeDefaultMacCaptureCapability,
  probeNativeInput = probeDefaultMacInputCapability,
  applyNativeInput = applyDefaultMacNativeInputEvent,
  framePipeline = createMacSessionFramePipeline({
    sessionId,
    checks,
    probeNativeCapture
  }),
  liveSessionRuntime = createMacLiveSessionRuntime({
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
  readFrameFile = (localPath) => fs.readFileSync(localPath),
  now = () => new Date().toISOString()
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
  let transportRecoveryPromise = null;
  let lastRuntimePersistAtMs = 0;
  let lastPersistedRuntimeFrameId = null;
  let runtimePersistPromise = null;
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
      state.transportState = message.body?.hostConnected === false ? "reconnecting" : "live";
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

      if (message.body?.hostConnected !== false) {
        void promoteRecoveredStreamState();
      }
      return;
    }

    if (message.type === "transport_signal") {
      try {
        await handleWebRtcSignal(message.body);
      } catch (error) {
        state.transportError = error;
        scheduleWebRtcPeerRestart();
      }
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
        const previousFrameId = state.streamState?.frameState?.lastFrame?.frameId || null;
        const frameState = await framePipeline.capture();
        state.streamState = {
          ...state.streamState,
          frameState
        };

        if (frameState?.state === "ready" && frameState.lastFrame) {
          if (frameState.lastFrame.frameId !== previousFrameId) {
            void persistCurrentRuntimeState({
              force: previousFrameId === null
            });
          }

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

  async function promoteRecoveredStreamState() {
    if (transportRecoveryPromise || state.streamState?.state !== "reconnecting") {
      return state.streamState;
    }

    transportRecoveryPromise = (async () => {
      const nextStreamState = typeof liveSessionRuntime.resume === "function"
        ? await liveSessionRuntime.resume()
        : await liveSessionRuntime.start();
      state.streamState = nextStreamState;

      if (state.streamState?.ok === true && state.streamState.state === "active") {
        state.transportError = null;
        scheduleCaptureLoop();
      }

      return state.streamState;
    })();

    try {
      return await transportRecoveryPromise;
    } finally {
      transportRecoveryPromise = null;
    }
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

  function shouldPersistRuntimeState(frameState) {
    const frameId = frameState?.lastFrame?.frameId || null;

    if (!frameId) {
      return false;
    }

    const elapsedMs = Date.now() - lastRuntimePersistAtMs;

    if (frameId !== lastPersistedRuntimeFrameId) {
      return lastPersistedRuntimeFrameId === null || elapsedMs >= 2000;
    }

    return elapsedMs >= 5000;
  }

  async function persistCurrentRuntimeState({
    force = false
  } = {}) {
    if (!state.streamState) {
      return state.streamState;
    }

    if (runtimePersistPromise) {
      return runtimePersistPromise;
    }

    if (!force && !shouldPersistRuntimeState(state.streamState.frameState)) {
      return state.streamState;
    }

    const persistPromise = persistMacRuntimeSessionState({
      signalingService,
      accountId,
      sessionId,
      checks,
      probeNativeInput,
      streamState: state.streamState
    }).then((nextStreamState) => {
      state.streamState = nextStreamState;
      lastRuntimePersistAtMs = Date.now();
      lastPersistedRuntimeFrameId = nextStreamState?.frameState?.lastFrame?.frameId || lastPersistedRuntimeFrameId;
      return nextStreamState;
    }).finally(() => {
      if (runtimePersistPromise === persistPromise) {
        runtimePersistPromise = null;
      }
    });

    runtimePersistPromise = persistPromise;
    return persistPromise;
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
    state.lastInputState = applyMacInputEvent({
      checks,
      streamState: state.streamState,
      event,
      previousInputState: state.lastInputState?.state || null,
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
      if (peerConnection.remoteDescription?.type === "answer" && peerConnection.signalingState === "stable") {
        return;
      }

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
        const nextMetrics = await summarizeMacPeerConnectionMetrics(peerConnection);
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

async function summarizeMacPeerConnectionMetrics(peerConnection) {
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

async function recoverPersistedMacStream({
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
        buildRecoveredMacPresenceDevice({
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
      title: "Mac session is recovering",
      message: session.status === "reconnecting"
        ? "DeskPilot found the last Mac session and is keeping the reconnect path visible after the interruption."
        : "DeskPilot found a saved Mac session and is reopening it carefully after the interruption.",
      nextStep: "Use reconnect when you are ready, or panic disconnect if this session should close."
    })
  };
}

function createMacMissingRecoveryState() {
  return {
    state: "stopped",
    ok: true,
    session: null,
    presence: null,
    syncStatus: null,
    result: createPlainEnglishResult({
      kind: "info",
      title: "No live Mac session needed recovery",
      message: "DeskPilot did not find an unfinished Mac session to recover.",
      nextStep: "Start a new stream when you are ready."
    })
  };
}

function buildRecoveredMacPresenceDevice({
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
    platform: "mac",
    label: existingDevice?.label || "Mac host",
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

export function renderMacStreamingShell({
  account = null,
  device = null,
  streamState,
  uploads = []
}) {
  const latestUpload = pickLatestHostUpload({
    uploads,
    deviceId: device?.deviceId || streamState?.presence?.device?.deviceId || streamState?.session?.deviceId || null,
    sessionId: streamState?.session?.sessionId || null
  });

  return renderMacShellFrame({
    eyebrow: "DeskPilot Host",
    title: device?.label || "Mac screen stream",
    intro: "Screen streaming is separate from input control so the host can start sharing safely before control is enabled.",
    status: streamState?.result || createPlainEnglishResult({
      kind: "info",
      title: "Screen stream is waiting to start",
      message: "DeskPilot has not announced this Mac stream yet.",
      nextStep: "Start the stream when you are ready to share the screen."
    }),
    rows: [
      {
        label: "Account",
        value: account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"
      },
      {
        label: "Device",
        value: device?.label || device?.deviceId || "Mac host"
      },
      {
        label: "Stream state",
        value: humanizeStreamState(streamState?.state)
      },
      {
        label: "Session quality",
        value: humanizeMacSessionQuality(streamState?.qualityLabel)
      },
      {
        label: "Native capture",
        value: describeMacCaptureCapability(streamState?.captureCapability)
      },
      {
        label: "Control mode",
        value: humanizeMacControlState(streamState?.controlState)
      },
      {
        label: "Latest frame",
        value: describeMacFrameState(streamState?.frameState)
      },
      {
        label: "Host status",
        value: humanizeHostPresenceState(streamState?.presence?.device?.status || device?.status)
      },
      {
        label: "Input control",
        value: describeMacInputRow(streamState)
      },
      {
        label: "Latest saved file",
        value: latestUpload ? describeHostUpload(latestUpload) : "No saved files yet"
      }
    ],
    footer: "This screen now follows the persisted DeskPilot session lifecycle, while input control still stays behind the separate permissions gate."
  });
}

export function checkMacInputControl({
  checks = {},
  streamState = null,
  previousState = null,
  inputCapability = null,
  probeNativeInput = probeDefaultMacInputCapability
} = {}) {
  const permissionCheck = checkMacHostPermissions({ checks });

  if (streamState?.state !== "active" || streamState?.ok !== true) {
    return {
      state: "blocked",
      ok: false,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Input control needs a live screen stream",
        message: "DeskPilot only accepts Mac input while the screen stream is active.",
        nextStep: "Start or recover the screen stream, then try input again."
      })
    };
  }

  if (permissionCheck.capabilities.input !== "allowed") {
    const revoked = previousState === "allowed";

    return {
      state: revoked ? "revoked" : "blocked",
      ok: false,
      result: createPlainEnglishResult({
        kind: "warning",
        title: revoked ? "Input control was turned off" : "Input control still needs permission",
        message: revoked
          ? "DeskPilot stopped accepting Mac input because input control permission was turned off during the session."
          : "DeskPilot cannot send mouse or keyboard input until this Mac allows input control.",
        nextStep: "Open the Mac permissions screen, allow input control, and try again."
      })
    };
  }

  const resolvedInputCapability = inputCapability || detectMacInputCapability({
    checks,
    probeNativeInput
  });

  if (!resolvedInputCapability.ok) {
    return {
      state: "blocked",
      ok: false,
      inputCapability: resolvedInputCapability,
      result: resolvedInputCapability.result
    };
  }

  if (resolvedInputCapability.state === "limited") {
    return {
      state: "limited",
      ok: true,
      inputCapability: resolvedInputCapability,
      result: createPlainEnglishResult({
        kind: "info",
        title: "Input control is partly ready",
        message: "DeskPilot can send some native Mac input now, but pointer control still needs a fuller local helper path.",
        nextStep: "Keep the stream open and use the supported Mac input actions for now."
      })
    };
  }

  return {
    state: "allowed",
    ok: true,
    inputCapability: resolvedInputCapability,
    result: createPlainEnglishResult({
      kind: "success",
      title: "Input control is ready",
      message: "DeskPilot can accept bounded mouse and keyboard events for this live stream.",
      nextStep: "Keep the screen stream open while remote input continues."
    })
  };
}

export function applyMacInputEvent({
  checks = {},
  streamState = null,
  event,
  previousInputState = null,
  inputCapability = null,
  probeNativeInput = probeDefaultMacInputCapability,
  applyNativeInput = applyDefaultMacNativeInputEvent
}) {
  const inputControl = checkMacInputControl({
    checks,
    streamState,
    previousState: previousInputState,
    inputCapability,
    probeNativeInput
  });

  if (!inputControl.ok) {
    return {
      ...inputControl,
      appliedEvent: null
    };
  }

  if (!remoteControlActions.includes(event?.action)) {
    return {
      state: "blocked",
      ok: false,
      appliedEvent: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "This input action is not supported",
        message: "DeskPilot only accepts the bounded input actions that are part of the shared remote-control contract.",
        nextStep: "Send a supported mouse or keyboard event and try again."
      })
    };
  }

  const appliedEvent = sanitizeMacInputEvent(event);
  const resolvedInputCapability = inputControl.inputCapability || detectMacInputCapability({
    checks,
    probeNativeInput
  });

  if (!supportsMacInputAction({
    inputCapability: resolvedInputCapability,
    action: appliedEvent.action
  })) {
    return {
      state: "unsupported",
      ok: false,
      inputCapability: resolvedInputCapability,
      appliedEvent: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "This Mac cannot apply that control action yet",
        message: describeMacUnsupportedInputAction({
          action: appliedEvent.action,
          inputCapability: resolvedInputCapability
        }),
        nextStep: "Use one of the supported input actions for this Mac runtime, or install the fuller native helper path first."
      })
    };
  }

  try {
    applyNativeInput({
      event: appliedEvent,
      inputCapability: resolvedInputCapability
    });
  } catch (error) {
    return {
      state: "blocked",
      ok: false,
      inputCapability: resolvedInputCapability,
      appliedEvent: null,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Mac input needs another try",
        message: "DeskPilot could not apply that Mac input action through the native runtime.",
        nextStep: "Retry the action, or reopen the Mac control session if native input stopped responding."
      }),
      error
    };
  }

  return {
    ...inputControl,
    inputCapability: resolvedInputCapability,
    appliedEvent,
    result: createPlainEnglishResult({
      kind: "success",
      title: "Input control is ready",
      message: describeMacInputEvent(appliedEvent),
      nextStep: "Keep the stream open while remote input continues."
    })
  };
}

export function renderMacInputControlShell({
  device = null,
  streamState = null,
  inputState = null
} = {}) {
  return renderMacShellFrame({
    eyebrow: "DeskPilot Host",
    title: device?.label || "Mac input control",
    intro: "Mouse and keyboard control only unlock after the stream is live and Mac input permission is allowed.",
    status: inputState?.result || createPlainEnglishResult({
      kind: "info",
      title: "Input control is waiting to start",
      message: "DeskPilot has not received a bounded input event for this session yet.",
      nextStep: "Start the screen stream first, then send a supported input action."
    }),
    rows: [
      {
        label: "Device",
        value: device?.label || device?.deviceId || "Mac host"
      },
      {
        label: "Stream state",
        value: humanizeStreamState(streamState?.state)
      },
      {
        label: "Input state",
        value: humanizeInputState(inputState?.state)
      },
      {
        label: "Native input",
        value: describeMacInputCapability(inputState?.inputCapability)
      },
      {
        label: "Last input",
        value: inputState?.appliedEvent ? describeMacInputEvent(inputState.appliedEvent) : "No input event applied yet"
      }
    ],
    footer: "Input control stays behind the shared permissions policy, and revoked access is surfaced immediately instead of silently failing."
  });
}

export function detectMacInputCapability({
  checks = {},
  platform = process.platform,
  probeNativeInput = probeDefaultMacInputCapability
} = {}) {
  const permissionCheck = checkMacHostPermissions({ checks });

  if (permissionCheck.capabilities.input !== "allowed") {
    return {
      state: "blocked",
      ok: false,
      driver: null,
      pointer: false,
      keyboard: false,
      scroll: false,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Native input still needs permission",
        message: "DeskPilot cannot start native Mac input until input control permission is allowed.",
        nextStep: "Open the Mac permissions screen, allow input control, and try again."
      })
    };
  }

  if (platform !== "darwin") {
    return {
      state: "unavailable",
      ok: false,
      driver: null,
      pointer: false,
      keyboard: false,
      scroll: false,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Native Mac input is unavailable here",
        message: "DeskPilot did not detect a macOS runtime, so native Mac input cannot start on this host.",
        nextStep: "Run this host on macOS when you need native control."
      })
    };
  }

  const nativeInput = probeNativeInput();
  const pointer = nativeInput.pointer === true;
  const keyboard = nativeInput.keyboard === true;
  const scroll = nativeInput.scroll === true;

  if (!pointer && !keyboard && !scroll) {
    return {
      state: "unavailable",
      ok: false,
      driver: nativeInput.driver || null,
      pointer,
      keyboard,
      scroll,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Native Mac input is not ready on this host",
        message: nativeInput.message || "DeskPilot could not find a usable native Mac input helper on this host.",
        nextStep: "Keep using view-only recovery until the native Mac input path is available."
      })
    };
  }

  if (!pointer || !keyboard || !scroll) {
    return {
      state: "limited",
      ok: true,
      driver: nativeInput.driver || "partial-native",
      pointer,
      keyboard,
      scroll,
      result: createPlainEnglishResult({
        kind: "info",
        title: "Native Mac input is partly ready",
        message: "DeskPilot can use a smaller native Mac input path right now, but not every control action is available yet.",
        nextStep: "Use the supported Mac input actions, or add the fuller native helper path for broader control."
      })
    };
  }

  return {
    state: "ready",
    ok: true,
    driver: nativeInput.driver || "cliclick",
    pointer,
    keyboard,
    scroll,
    result: createPlainEnglishResult({
      kind: "success",
      title: "Native Mac input is ready",
      message: "DeskPilot can send bounded mouse, keyboard, and scroll actions through the native Mac helper path.",
      nextStep: "Keep the live session open while remote control continues."
    })
  };
}

export function evaluateMacBrowsePath({
  rootPaths = [],
  targetPath,
  checks = {}
}) {
  return evaluateFileBrowserPath({
    platform: "mac",
    rootPaths,
    targetPath,
    checks
  });
}

export function createMacUploadTarget({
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
    successMessage: "DeskPilot prepared an owner-scoped upload path for this Mac host."
  });
}

export async function persistMacUploadMetadata({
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
  return persistMacStorageMetadata({
    target: createMacUploadTarget({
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

export function createMacArtifactPath({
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
    successMessage: "DeskPilot prepared an owner-scoped artifact path for this Mac session."
  });
}

export async function persistMacArtifactMetadata({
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
  return persistMacStorageMetadata({
    target: createMacArtifactPath({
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

function renderMacShellFrame({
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
    <main data-app="deskpilot-mac-host">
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

function humanizeRegistrationStatus(status) {
  switch (status) {
    case "registered":
      return "ready and saved";
    case "refreshed":
      return "record refreshed";
    case "heartbeat":
    case "online":
      return "online and ready";
    case "connecting":
      return "reconnecting";
    case "needs_attention":
      return "needs attention";
    case "retrying":
      return "waiting for retry";
    case "blocked":
      return "access blocked";
    case "duplicate":
      return "linked to another account";
    case "conflict":
      return "account conflict";
    default:
      return "waiting to start";
  }
}

function resolveMacRegistrationFailureStatus(result) {
  if (result.title === "Access is still blocked") {
    return "blocked";
  }

  return "retrying";
}

function buildMacPresenceRetry({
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
    platform: "mac",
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
    "DeskPilot lost the account connection for this Mac, but it will keep retrying in the background."
  );

  return {
    status: "retrying",
    device,
    syncSnapshot,
    result: createPlainEnglishResult({
      kind: "info",
      title: "Mac host will reconnect",
      message: "DeskPilot could not refresh this Mac heartbeat right now, so the host switched into a reconnecting state.",
      nextStep: "Keep this Mac open and online while DeskPilot restores the account connection."
    })
  };
}

function buildMacPersistedPresenceState({
  syncEngine,
  device
}) {
  syncEngine.upsertLocalDevice(device);

  return {
    status: device?.status === "needs_attention" ? "needs_attention" : "heartbeat",
    device,
    syncSnapshot: syncEngine.getSnapshot(),
    result: createPlainEnglishResult({
      kind: device?.status === "needs_attention" ? "warning" : "success",
      title: device?.status === "needs_attention" ? "Mac host needs attention" : "Mac host heartbeat is live",
      message: device?.status === "needs_attention"
        ? "DeskPilot has not seen a fresh Mac heartbeat lately, so this host needs attention before another live session starts."
        : "DeskPilot matched this Mac host to the latest saved device state.",
      nextStep: device?.status === "needs_attention"
        ? "Open the Mac host and let it refresh its heartbeat."
        : "Keep this Mac open while DeskPilot keeps the heartbeat fresh."
    })
  };
}

function resolveMacPresenceStatus({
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

function resolveMacPresenceTitle({
  lifecycle,
  existingDevice
}) {
  if (!existingDevice) {
    return "Host registration is complete";
  }

  if (lifecycle === "heartbeat") {
    return "Mac host heartbeat is live";
  }

  return "Host registration was refreshed";
}

function resolveMacPresenceMessage({
  lifecycle,
  existingDevice
}) {
  if (!existingDevice) {
    return "DeskPilot added this Mac host to the signed-in account device list.";
  }

  if (lifecycle === "heartbeat") {
    return "DeskPilot refreshed this Mac heartbeat so the signed-in account still sees the host as live.";
  }

  return "DeskPilot refreshed this Mac host in the signed-in account device list.";
}

function humanizeCapabilityName(capability) {
  switch (capability) {
    case "screen":
      return "Screen capture";
    case "input":
      return "Input control";
    case "file_browser":
      return "File browser";
    case "clipboard":
      return "Clipboard";
    case "microphone":
      return "Microphone";
    default:
      return capability.replaceAll("_", " ");
  }
}

function humanizeCapabilityState(state) {
  switch (state) {
    case "allowed":
      return "ready";
    case "degraded":
      return "limited";
    case "blocked":
      return "needs permission";
    default:
      return state;
  }
}

function normalizeMacStreamState(state, response, presence = null, captureCapability = null) {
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

function humanizeStreamState(state) {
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

function describeMacCaptureCapability(captureCapability) {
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
      return "checking native capture";
  }
}

function describeMacFrameState(frameState) {
  if (!frameState) {
    return "Waiting for the first live frame";
  }

  if (frameState.lastFrame) {
    const dimensions = frameState.lastFrame.width && frameState.lastFrame.height
      ? `${frameState.lastFrame.width}x${frameState.lastFrame.height}`
      : null;

    return [
      "last frame ready",
      dimensions,
      frameState.lastFrame.sizeBytes ? `${frameState.lastFrame.sizeBytes} bytes` : null
    ].filter(Boolean).join(" • ");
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

function describeMacInputCapability(inputCapability) {
  if (!inputCapability) {
    return "Checking native input";
  }

  switch (inputCapability.state) {
    case "ready":
      return `ready via ${inputCapability.driver || "native input"}`;
    case "limited":
      return `limited via ${inputCapability.driver || "native input"}`;
    case "blocked":
      return "needs input permission";
    case "unavailable":
      return "not available on this host";
    default:
      return "Checking native input";
  }
}

function describeMacInputRow(streamState) {
  if (streamState?.state !== "active") {
    return "Waiting for a live session.";
  }

  switch (streamState?.controlState) {
    case "control_ready":
      return "Active control is ready.";
    case "keyboard_only":
      return "Keyboard control is ready, but pointer control is limited.";
    case "permission_blocked":
      return "Control is waiting on Mac input permission.";
    case "view_only":
      return "This session is view-only on this host.";
    default:
      return "Ready when Mac input permission is allowed.";
  }
}

function humanizeMacSessionQuality(qualityLabel) {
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

function humanizeMacControlState(controlState) {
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

function humanizeHostPresenceState(status) {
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

function supportsMacInputAction({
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

function describeMacUnsupportedInputAction({
  action,
  inputCapability
}) {
  if (["pointer_move", "pointer_down", "pointer_up"].includes(action)) {
    return inputCapability?.pointer
      ? "DeskPilot could not confirm Mac pointer control for this action yet."
      : "DeskPilot still needs the fuller native Mac pointer helper before it can move or click the pointer.";
  }

  if (action === "scroll") {
    return inputCapability?.scroll
      ? "DeskPilot could not confirm Mac scroll control for this action yet."
      : "DeskPilot still needs native Mac scroll support before it can apply this scroll action.";
  }

  return inputCapability?.keyboard
    ? "DeskPilot could not confirm the native Mac keyboard path for this action yet."
    : "DeskPilot still needs native Mac keyboard support before it can apply this key action.";
}

async function attachMacFramePipelineState({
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
    stopReason || "DeskPilot paused Mac frame capture because the live session is not active."
  );

  return {
    ...streamState,
    frameState
  };
}

async function persistMacRuntimeSessionState({
  signalingService,
  accountId,
  sessionId,
  checks,
  probeNativeInput = probeDefaultMacInputCapability,
  streamState,
  previewMessage = null
}) {
  const runtimeState = buildMacRuntimeSessionState({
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

function buildMacRuntimeSessionState({
  streamState,
  checks,
  probeNativeInput = probeDefaultMacInputCapability,
  previewMessage = null
}) {
  const inputCapability = detectMacInputCapability({
    checks,
    probeNativeInput
  });
  const captureState = resolveMacCaptureState(streamState);
  const controlState = resolveMacControlState({
    streamState,
    inputCapability
  });
  const qualityLabel = resolveMacQualityLabel({
    streamState,
    captureState,
    controlState
  });

  return {
    inputCapability,
    captureState,
    controlState,
    qualityLabel,
    runtimePreviewMessage: previewMessage || describeMacRuntimePreview({
      streamState,
      captureState,
      controlState
    }),
    result: streamState?.result
  };
}

function resolveMacCaptureState(streamState) {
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

function resolveMacControlState({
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

function resolveMacQualityLabel({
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

function describeMacRuntimePreview({
  streamState,
  captureState,
  controlState
}) {
  if (streamState?.state === "reconnecting") {
    return "DeskPilot is reconnecting this Mac session and pausing fresh frames until the host is stable again.";
  }

  if (streamState?.state === "stopped") {
    return "DeskPilot stopped the Mac session and paused live capture and control.";
  }

  if (captureState === "live" && controlState === "control_ready") {
    return "DeskPilot is sharing this Mac with live frames and active control.";
  }

  if (captureState === "live" && controlState === "keyboard_only") {
    return "DeskPilot is sharing live Mac frames, but control is limited on this host.";
  }

  if (captureState === "permission_blocked") {
    return "DeskPilot opened the Mac session, but live capture still needs screen permission.";
  }

  if (captureState === "view_only") {
    return "DeskPilot opened the Mac session in a view-only state because fuller native capture is unavailable.";
  }

  return streamState?.result?.message || "DeskPilot is preparing the Mac remote session.";
}

function probeDefaultMacCaptureCapability() {
  if (!commandExists("screencapture")) {
    return {
      available: false,
      driver: "screencapture",
      frameFormat: "jpeg",
      message: "DeskPilot could not find the built-in screencapture tool on this Mac."
    };
  }

  return {
    available: true,
    driver: "screencapture",
    displayCapture: true,
    windowCapture: true,
    frameFormat: "jpeg"
  };
}

function probeDefaultMacInputCapability() {
  if (commandExists("cliclick")) {
    return {
      driver: "cliclick",
      pointer: true,
      keyboard: true,
      scroll: true
    };
  }

  if (commandExists("osascript")) {
    return {
      driver: "osascript",
      pointer: false,
      keyboard: true,
      scroll: false,
      message: "DeskPilot found AppleScript keyboard control, but pointer and scroll still need a fuller Mac helper."
    };
  }

  return {
    driver: null,
    pointer: false,
    keyboard: false,
    scroll: false,
    message: "DeskPilot could not find a usable native Mac input helper on this host."
  };
}

function defaultMacFrameCapture({
  outputPath
}) {
  execFileSync("screencapture", [
    "-x",
    "-t",
    "jpg",
    outputPath
  ], {
    stdio: "ignore"
  });

  const stats = fs.statSync(outputPath);

  return {
    localPath: outputPath,
    contentType: "image/jpeg",
    sizeBytes: stats.size,
    source: "screencapture"
  };
}

function applyDefaultMacNativeInputEvent({
  event,
  inputCapability
}) {
  if (inputCapability?.driver === "cliclick") {
    execFileSync("cliclick", [
      buildCliclickCommand(event)
    ], {
      stdio: "ignore"
    });
    return;
  }

  if (inputCapability?.driver === "osascript" && event.action === "key_down") {
    execFileSync("osascript", [
      "-e",
      `tell application "System Events" to keystroke ${appleScriptString(event.key || "")}`
    ], {
      stdio: "ignore"
    });
    return;
  }

  throw new Error("Native Mac input is not available for this action.");
}

function buildMacFrameOutputPath({
  sessionId,
  workDir = os.tmpdir()
}) {
  return path.join(
    workDir,
    `deskpilot-mac-frame-${sanitizeMacFrameFileComponent(sessionId)}.jpg`
  );
}

function createMacFrameId({
  sessionId,
  capturedAt
}) {
  return `${sessionId}-${capturedAt}`
    .replace(/[^a-zA-Z0-9-_]/g, "-");
}

function createMacFramePipelineState({
  state,
  active,
  captureCapability,
  lastFrame,
  result,
  error = null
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

function commandExists(command) {
  try {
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

function sanitizeMacFrameFileComponent(value) {
  return String(value || "session")
    .replace(/[^a-zA-Z0-9-_]/g, "-");
}

function buildCliclickCommand(event) {
  switch (event.action) {
    case "pointer_move":
      return `m:${event.x ?? 0},${event.y ?? 0}`;
    case "pointer_down":
      return `dd:${event.x ?? 0},${event.y ?? 0}`;
    case "pointer_up":
      return `du:${event.x ?? 0},${event.y ?? 0}`;
    case "scroll":
      return `w:${event.deltaY ?? 0},${event.deltaX ?? 0}`;
    case "key_down":
      return `kp:${event.key || ""}`;
    case "key_up":
      return `kp:${event.key || ""}`;
    default:
      throw new Error("Unsupported cliclick action.");
  }
}

function appleScriptString(value) {
  return `"${String(value || "").replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

async function persistMacStorageMetadata({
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
    uploadId: uploadId || createStorageMetadataId({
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
    displayName: summarizeStoredFileName(relativePath),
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

function pickLatestHostUpload({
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

function describeHostUpload(upload) {
  return `${upload.displayName || summarizeStoredFileName(upload.path)} • ${humanizeUploadStatus(upload.status)}`;
}

function humanizeUploadStatus(status) {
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

function summarizeStoredFileName(pathOrRelativePath) {
  const normalized = String(pathOrRelativePath || "").replaceAll("\\", "/");
  const parts = normalized.split("/").filter(Boolean);
  return parts[parts.length - 1] || "saved file";
}

function createStorageMetadataId({
  deviceId,
  sessionId,
  relativePath,
  timestamp
}) {
  return [deviceId || "device", sessionId || "upload", summarizeStoredFileName(relativePath), timestamp]
    .join("-")
    .replace(/[^a-zA-Z0-9-_]/g, "-");
}

async function callMacPersistedSignal({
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
    if (!shouldFallbackToLegacySignal(error)) {
      throw error;
    }

    return legacyCall();
  }
}

function shouldFallbackToLegacySignal(error) {
  const text = typeof error?.message === "string"
    ? error.message.toLowerCase()
    : "";

  return text.includes("deskpilot needs deskpilot_firebase_project_id")
    || text.includes("gcloud_project");
}

function sanitizeMacInputEvent(event = {}) {
  return {
    action: event.action,
    x: numberOrNull(event.x),
    y: numberOrNull(event.y),
    deltaX: numberOrNull(event.deltaX),
    deltaY: numberOrNull(event.deltaY),
    key: typeof event.key === "string" ? event.key.slice(0, 32) : null
  };
}

function describeMacInputEvent(event) {
  switch (event.action) {
    case "pointer_move":
      return `Pointer moved to ${event.x ?? 0}, ${event.y ?? 0}.`;
    case "pointer_down":
      return `Pointer press started at ${event.x ?? 0}, ${event.y ?? 0}.`;
    case "pointer_up":
      return `Pointer press ended at ${event.x ?? 0}, ${event.y ?? 0}.`;
    case "scroll":
      return `Scroll event applied with ${event.deltaX ?? 0}, ${event.deltaY ?? 0}.`;
    case "key_down":
      return `Key press started for ${event.key || "the selected key"}.`;
    case "key_up":
      return `Key press ended for ${event.key || "the selected key"}.`;
    default:
      return "Bounded input event applied.";
  }
}

function humanizeInputState(state) {
  switch (state) {
    case "allowed":
      return "ready";
    case "limited":
      return "limited";
    case "blocked":
      return "blocked";
    case "revoked":
      return "permission revoked";
    case "unsupported":
      return "not supported here";
    default:
      return "waiting to start";
  }
}

function numberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function resolvePresenceField(nextValue, currentValue) {
  return nextValue === undefined ? currentValue ?? null : nextValue;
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

export function createMacDesktopShellApp(input = {}) {
  const stage = resolveMacDesktopShellStage(input);
  const background = normalizeMacDesktopBackground(input.background);

  return {
    appId: "deskpilot.desktop.mac",
    platform: "mac",
    stage,
    window: {
      title: "DeskPilot for Mac",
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
    html: renderMacDesktopShellApp({
      ...input,
      stage,
      background
    })
  };
}

export function renderMacDesktopShellApp(input = {}) {
  const stage = resolveMacDesktopShellStage(input);
  const background = normalizeMacDesktopBackground(input.background);
  const sections = {
    welcome: renderMacDesktopWelcomeScreen(input),
    auth: renderMacDesktopAuthFlow(input),
    onboarding: renderMacDesktopOnboardingWizard(input),
    permissions: renderMacDesktopPermissionGuide(input),
    ready: renderMacDesktopReadyState(input),
    background: renderMacDesktopBackgroundMode({
      ...input,
      background
    })
  };

  return renderMacDesktopShellFrame({
    stage,
    title: "DeskPilot for Mac",
    intro: "A calm host shell that keeps this Mac connected, understandable, and ready for later Electron launch.",
    primarySection: sections[stage] || sections.welcome,
    secondarySections: [
      renderMacDesktopSummaryCard({
        account: input.account,
        device: input.device,
        registration: input.registration,
        presence: input.presence,
        streamState: input.streamState
      }),
      stage === "background"
        ? ""
        : renderMacDesktopBackgroundMode({
            background,
            compact: true
          })
    ]
  });
}

export function renderMacDesktopWelcomeScreen({
  account = null,
  device = null
} = {}) {
  return renderMacDesktopCard({
    eyebrow: "Welcome",
    title: "Set up this Mac once, then let DeskPilot keep it ready",
    message: "DeskPilot keeps remote help, device status, and reconnect copy in one simple desktop shell instead of a developer console.",
    body: renderMacDesktopList([
      hasMacDesktopLinkedAccount(account)
        ? `Account linked: ${account.label || account.displayName || account.email || account.accountId}`
        : "Link your DeskPilot account to this Mac.",
      device?.label
        ? `Current device name: ${device.label}`
        : "Give this Mac a clear name so it is easy to find later.",
      "Review permissions, then leave DeskPilot running quietly in the background."
    ]) + renderMacDesktopActions([
      "Connect account",
      "Name this Mac",
      "Review permissions"
    ])
  });
}

export function renderMacDesktopAuthFlow({
  auth = {},
  account = null
} = {}) {
  const authState = evaluateMacDesktopAuthFlow({
    auth,
    account
  });

  return renderMacDesktopCard({
    eyebrow: "Account",
    title: authState.title,
    message: authState.message,
    body: renderMacDesktopList([
      `Email: ${authState.email || "Add the DeskPilot account email for this Mac."}`,
      `Link code: ${authState.linkCode || "Paste the short link code from the DeskPilot web app."}`,
      authState.modeLabel,
      "If sign-in needs another try, the web app can still handle password reset before this Mac retries the link."
    ]) + renderMacDesktopActions([
      authState.primaryAction,
      "Use web sign-in instead",
      "Need a reset link?"
    ])
  });
}

export function renderMacDesktopOnboardingWizard({
  account = null,
  auth = {},
  onboarding = {},
  device = null,
  checks = {},
  background = {}
} = {}) {
  const deviceName = onboarding.deviceName || device?.label || "This Mac";
  const permissionCheck = checkMacHostPermissions({
    checks
  });
  const steps = [
    {
      label: "Connect your DeskPilot account",
      value: hasMacDesktopLinkedAccount(account) || auth?.state === "signed_in" ? "Done" : "Still needed"
    },
    {
      label: "Name this Mac",
      value: deviceName ? `Ready as ${deviceName}` : "Choose a clear device name"
    },
    {
      label: "Review permissions",
      value: permissionCheck.state === "allowed" ? "Ready" : "Needs review"
    },
    {
      label: "Keep DeskPilot available",
      value: normalizeMacDesktopBackground(background).enabled ? "Runs in the background" : "Will quit when you close it"
    }
  ];
  const completedSteps = steps.filter((step) => /done|ready|runs/i.test(step.value)).length;

  return renderMacDesktopCard({
    eyebrow: "Setup",
    title: "A short setup path gets this Mac ready",
    message: `DeskPilot is using a short four-step setup. ${completedSteps} of ${steps.length} steps already look ready.`,
    body: renderMacDesktopList(steps.map((step) => `${step.label}: ${step.value}`)) + renderMacDesktopActions([
      "Continue setup",
      "Rename this Mac",
      "Open permissions"
    ])
  });
}

export function renderMacDesktopPermissionGuide({
  checks = {},
  platform = process.platform,
  account = null,
  device = null
} = {}) {
  const permissionCheck = checkMacHostPermissions({
    checks
  });
  const captureCapability = detectMacCaptureCapability({
    checks,
    platform
  });
  const inputCapability = detectMacInputCapability({
    checks,
    platform
  });

  return renderMacDesktopCard({
    eyebrow: "Permissions",
    title: device?.label ? `Review permissions for ${device.label}` : "Review Mac permissions",
    message: permissionCheck.result.message,
    body: renderMacDesktopList([
      `Account: ${account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"}`,
      ...permissionCapabilities.map((capability) =>
        `${humanizeCapabilityName(capability)}: ${humanizeCapabilityState(permissionCheck.capabilities[capability])}`
      ),
      `Screen capture: ${captureCapability.result.title}`,
      `Remote input: ${inputCapability.result.title}`,
      "Full access is on by default for the owner, and DeskPilot keeps every missing permission visible before live help begins."
    ]) + renderMacDesktopActions([
      "Open Mac permissions",
      "Retry permission check",
      "Continue when ready"
    ])
  });
}

export function renderMacDesktopReadyState({
  account = null,
  device = null,
  registration = null,
  presence = null,
  streamState = null,
  checks = {}
} = {}) {
  const readyResult = buildMacDesktopReadyResult({
    account,
    device,
    registration,
    presence,
    streamState,
    checks
  });
  const resolvedDevice = presence?.device || registration?.device || device || null;

  return renderMacDesktopCard({
    eyebrow: "Ready",
    title: readyResult.title,
    message: readyResult.message,
    body: renderMacDesktopList([
      `Account: ${account?.label || account?.displayName || account?.email || account?.accountId || "Signed-in account"}`,
      `Mac: ${resolvedDevice?.label || "Waiting for device name"}`,
      `Host status: ${humanizeRegistrationStatus(presence?.status || registration?.status || resolvedDevice?.status)}`,
      `Live session: ${resolveMacDesktopSessionSummary(streamState)}`,
      readyResult.nextStep || "DeskPilot will keep this Mac ready in the background."
    ]) + renderMacDesktopActions([
      "Open status",
      "View permissions",
      "Run in background"
    ])
  });
}

export function renderMacDesktopBackgroundMode({
  background = {},
  compact = false
} = {}) {
  const resolvedBackground = normalizeMacDesktopBackground(background);

  return renderMacDesktopCard({
    eyebrow: compact ? "Background" : "Menu bar",
    title: compact ? "Background mode stays visible" : "DeskPilot can stay ready from the menu bar",
    message: resolvedBackground.enabled
      ? "Closing the main window can hide DeskPilot instead of shutting the host down unexpectedly."
      : "DeskPilot can still quit fully when you prefer a one-shot host session.",
    body: renderMacDesktopList([
      `Close behavior: ${resolvedBackground.closeBehavior === "hide_to_background" ? "Hide to the menu bar and keep the host ready." : "Quit the app completely."}`,
      `Restore path: ${resolvedBackground.restoreHint}`,
      `Tray label: ${resolvedBackground.label}`
    ]) + (compact ? "" : renderMacDesktopActions([
      "Keep running in background",
      "Open DeskPilot again"
    ]))
  });
}

function resolveMacDesktopShellStage({
  stage = null,
  account = null,
  auth = {},
  device = null,
  checks = {},
  background = {}
} = {}) {
  if (stage) {
    return stage;
  }

  if (!hasMacDesktopLinkedAccount(account) && auth?.state !== "signed_in") {
    return "welcome";
  }

  if (!device?.label) {
    return "onboarding";
  }

  if (checkMacHostPermissions({
    checks
  }).state !== "allowed") {
    return "permissions";
  }

  if (normalizeMacDesktopBackground(background).previewOnly) {
    return "background";
  }

  return "ready";
}

function renderMacDesktopShellFrame({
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
  <body style="margin:0;background:#f4efe7;color:#1d2530;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
    <main data-app="deskpilot-mac-product-shell" data-stage="${escapeHtml(stage)}" style="max-width:1140px;margin:0 auto;padding:32px 20px 48px;">
      <section style="background:#132033;color:#f7fafc;border-radius:28px;padding:28px 28px 24px;box-shadow:0 20px 48px rgba(19,32,51,0.18);">
        <p style="margin:0 0 10px;font-size:12px;letter-spacing:0.16em;text-transform:uppercase;opacity:0.72;">DeskPilot for Mac</p>
        <h1 style="margin:0;font-size:36px;line-height:1.1;">${escapeHtml(title)}</h1>
        <p style="margin:12px 0 0;max-width:720px;font-size:16px;line-height:1.6;color:rgba(247,250,252,0.82);">${escapeHtml(intro)}</p>
        ${renderMacDesktopStageStrip(stage)}
      </section>
      <section style="display:grid;grid-template-columns:minmax(0,1.7fr) minmax(280px,0.9fr);gap:20px;margin-top:20px;">
        <div style="display:flex;flex-direction:column;gap:20px;">${primarySection}</div>
        <aside style="display:flex;flex-direction:column;gap:20px;">${secondarySections.filter(Boolean).join("")}</aside>
      </section>
    </main>
  </body>
</html>`;
}

function renderMacDesktopStageStrip(currentStage) {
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

function renderMacDesktopCard({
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

function renderMacDesktopList(items) {
  return `
    <ul style="margin:0;padding-left:18px;display:grid;gap:10px;color:#425466;line-height:1.6;">
      ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
    </ul>
  `;
}

function renderMacDesktopActions(actions) {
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

function renderMacDesktopSummaryCard({
  account = null,
  device = null,
  registration = null,
  presence = null,
  streamState = null
}) {
  const resolvedDevice = presence?.device || registration?.device || device || null;

  return renderMacDesktopCard({
    eyebrow: "Status",
    title: "What DeskPilot sees on this Mac",
    message: "This stays visible across setup so a non-technical user can tell whether the host is safe, linked, and ready.",
    body: renderMacDesktopList([
      `Account: ${account?.label || account?.displayName || account?.email || account?.accountId || "Not linked yet"}`,
      `Device: ${resolvedDevice?.label || "Still needs a name"}`,
      `Host: ${humanizeRegistrationStatus(presence?.status || registration?.status || resolvedDevice?.status)}`,
      `Session: ${resolveMacDesktopSessionSummary(streamState)}`,
      `Background: ${normalizeMacDesktopBackground({}).label}`
    ])
  });
}

function evaluateMacDesktopAuthFlow({
  auth = {},
  account = null
}) {
  const email = String(auth.email || account?.email || "").trim();
  const linkCode = String(auth.linkCode || "").trim();
  const mode = auth.mode || "link_code";

  if (hasMacDesktopLinkedAccount(account) || auth.state === "signed_in") {
    return {
      title: "This Mac is linked to your DeskPilot account",
      message: "DeskPilot can hand this signed-in account to the existing host runtime without exposing any lower-level setup steps.",
      email,
      linkCode,
      modeLabel: "Account link is complete.",
      primaryAction: "Continue to setup"
    };
  }

  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return {
      title: "Add a valid DeskPilot account email",
      message: "DeskPilot needs a real account email before this Mac can be linked safely.",
      email,
      linkCode,
      modeLabel: "Use the same email you use in the DeskPilot web app.",
      primaryAction: "Fix email"
    };
  }

  if (mode === "link_code" && linkCode && !/^[A-Z0-9-]{6,}$/i.test(linkCode)) {
    return {
      title: "That account link code looks incomplete",
      message: "Use the short DeskPilot link code from the web app so this Mac joins the right account.",
      email,
      linkCode,
      modeLabel: "Link code is the simplest way to connect this Mac without a full desktop auth stack yet.",
      primaryAction: "Fix link code"
    };
  }

  return {
    title: "Link this Mac to your DeskPilot account",
    message: "Use a short account-link flow now, then let the existing host runtime keep device state, permissions, and streaming in sync.",
    email,
    linkCode,
    modeLabel: mode === "email_sign_in"
      ? "Email sign-in can hand off to a later native auth window."
      : "Link code keeps setup short and reliable for the current desktop shell.",
    primaryAction: mode === "email_sign_in" ? "Continue with email" : "Link this Mac"
  };
}

function buildMacDesktopReadyResult({
  account = null,
  device = null,
  registration = null,
  presence = null,
  streamState = null,
  checks = {}
}) {
  const resolvedDevice = presence?.device || registration?.device || device || null;
  const permissionCheck = checkMacHostPermissions({
    checks
  });
  const hostStatus = presence?.status || registration?.status || resolvedDevice?.status || "waiting";

  if (!hasMacDesktopLinkedAccount(account)) {
    return createPlainEnglishResult({
      kind: "info",
      title: "DeskPilot still needs the account link",
      message: "This Mac is not fully ready until it is linked to the DeskPilot account that owns the host session.",
      nextStep: "Finish the account link, then return to the ready screen."
    });
  }

  if (hostStatus === "retrying" || hostStatus === "connecting") {
    return createPlainEnglishResult({
      kind: "info",
      title: "DeskPilot is reconnecting this Mac",
      message: "The host is still online enough to recover, but DeskPilot is waiting for the next clean heartbeat before it marks this Mac fully ready.",
      nextStep: "Keep this Mac open and online while DeskPilot reconnects in the background."
    });
  }

  if (hostStatus === "needs_attention") {
    return createPlainEnglishResult({
      kind: "warning",
      title: "DeskPilot needs one more check",
      message: "This Mac is linked, but the last saved host state says it still needs attention before another live help session starts.",
      nextStep: "Open the host window, let the heartbeat refresh, then check the ready state again."
    });
  }

  if (permissionCheck.state !== "allowed") {
    return createPlainEnglishResult({
      kind: "warning",
      title: "DeskPilot is nearly ready",
      message: "This Mac is linked and named, but one or more permissions still need review before the host is fully ready.",
      nextStep: "Finish the permission guide, then come back here for the final ready check."
    });
  }

  return createPlainEnglishResult({
    kind: "success",
    title: "DeskPilot is ready on this Mac",
    message: streamState?.state === "active"
      ? "This Mac is linked, named, permission-ready, and already holding a live session."
      : "This Mac is linked, named, permission-ready, and ready to stay online for future help sessions.",
    nextStep: "You can close the main window and let DeskPilot keep running in the background."
  });
}

function resolveMacDesktopSessionSummary(streamState) {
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

function hasMacDesktopLinkedAccount(account) {
  return Boolean(account?.accountId || account?.email || account?.label);
}

function normalizeMacDesktopBackground(background = {}) {
  const enabled = background.enabled !== false;
  return {
    enabled,
    startHidden: background.startHidden === true,
    closeBehavior: enabled ? "hide_to_background" : "quit",
    previewOnly: background.previewOnly === true,
    label: enabled
      ? "DeskPilot stays available from the menu bar"
      : "DeskPilot quits when the main window closes",
    restoreHint: enabled
      ? "Use the menu bar item to reopen DeskPilot whenever you need the full app again."
      : "Open DeskPilot again from Applications when you need to bring the host back."
  };
}
