import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import pngPackage from "pngjs";
import { WebSocket } from "ws";

import { createTransportMessage, createTransportUrl } from "../../../packages/protocol/src/index.js";
import { createSignalingService } from "../../../services/signaling/src/index.js";
import { createSyncEngine } from "../../../packages/sync-engine/src/index.js";

import {
  applyMacInputEvent,
  captureMacSessionFrame,
  createMacArtifactPath,
  createMacDesktopShellApp,
  detectMacCaptureCapability,
  detectMacInputCapability,
  createMacLiveSessionRuntime,
  createMacRealtimeTransportRuntime,
  createMacSessionFramePipeline,
  createMacHostPresenceRuntime,
  createMacUploadTarget,
  persistMacArtifactMetadata,
  persistMacUploadMetadata,
  evaluateMacBrowsePath,
  checkMacHostPermissions,
  checkMacInputControl,
  createMacHostBootEnvelope,
  handleMacStreamDisconnect,
  registerMacHost,
  renderMacDesktopAuthFlow,
  renderMacDesktopBackgroundMode,
  renderMacDesktopOnboardingWizard,
  renderMacDesktopPermissionGuide,
  renderMacDesktopReadyState,
  renderMacDesktopShellApp,
  renderMacDesktopWelcomeScreen,
  renderMacHostRegistration,
  renderMacInputControlShell,
  renderMacPermissionsCheck,
  renderMacStreamingShell,
  renderMacHostShell,
  syncMacHostPresence,
  startMacScreenStream,
  stopMacScreenStream
} from "../src/index.js";

const { PNG } = pngPackage;
const TINY_PNG_BUFFER = PNG.sync.write({
  width: 2,
  height: 2,
  data: Buffer.from([
    17, 24, 37, 255,
    17, 24, 37, 255,
    17, 24, 37, 255,
    17, 24, 37, 255
  ])
});

function createPersistedSignalingHarness() {
  const sessions = new Map();
  const signalingService = createSignalingService({
    loadPersistedSession: async ({ accountId, sessionId }) => sessions.get(`${accountId}:${sessionId}`) || null,
    persistSession: async ({ accountId, sessionId, session }) => {
      sessions.set(`${accountId}:${sessionId}`, structuredClone(session));
    }
  });

  return {
    signalingService,
    sessions
  };
}

function waitForSocketMessage(socket, messageType) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timed out waiting for websocket message ${messageType}.`));
    }, 3000);

    socket.on("message", function handleMessage(buffer) {
      const message = JSON.parse(buffer.toString("utf8"));

      if (message.type !== messageType) {
        return;
      }

      clearTimeout(timeout);
      socket.off("message", handleMessage);
      resolve(message);
    });
  });
}

function createFakeWebRtcHarness() {
  let statsReport = new Map();
  const connections = [];

  return {
    setStats(nextStats) {
      statsReport = nextStats;
    },
    connectionCount() {
      return connections.length;
    },
    failLatestConnection() {
      connections.at(-1)?.fail();
    },
    createPeerConnection() {
      const controlChannel = {
        readyState: "open",
        close() {
          this.readyState = "closed";
          this.onclose?.();
        },
        send() {},
        onopen: null,
        onclose: null,
        onmessage: null
      };
      const peerConnection = {
        connectionState: "connected",
        localDescription: {
          type: "offer",
          sdp: "fake-offer"
        },
        addTrack() {
          return {
            async setParameters() {}
          };
        },
        createDataChannel() {
          queueMicrotask(() => {
            controlChannel.onopen?.();
            peerConnection.onconnectionstatechange?.();
          });
          return controlChannel;
        },
        async createOffer() {
          return this.localDescription;
        },
        async setLocalDescription(description) {
          this.localDescription = description;
        },
        async setRemoteDescription() {},
        async addIceCandidate() {},
        async getStats() {
          return statsReport;
        },
        fail() {
          this.connectionState = "failed";
          peerConnection.onconnectionstatechange?.();
        },
        close() {
          this.connectionState = "closed";
          this.onconnectionstatechange?.();
        },
        onicecandidate: null,
        onconnectionstatechange: null
      };

      connections.push(peerConnection);
      return peerConnection;
    },
    createSessionDescription: (description) => description,
    createIceCandidate: (candidate) => candidate,
    createVideoSource: () => ({
      createTrack() {
        return {
          stop() {}
        };
      },
      onFrame() {}
    })
  };
}

test("mac host shell covers first launch clearly", () => {
  const html = renderMacHostShell();

  assert.match(html, /This Mac is ready to become a DeskPilot host/);
  assert.match(html, /Not signed in yet/);
  assert.match(html, /waiting for registration/i);
});

test("mac host shell covers signed-in launch clearly", () => {
  const html = renderMacHostShell({
    state: "signed_in",
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    device: {
      deviceId: "mac-host-1",
      label: "Front Desk Mac",
      status: "ready for setup"
    }
  });

  assert.match(html, /Host shell is signed in/);
  assert.match(html, /Support desk/);
  assert.match(html, /Front Desk Mac/);
  assert.match(html, /ready for setup/);
});

test("mac host boot envelope stays aligned with registration flow", () => {
  const envelope = createMacHostBootEnvelope({
    accountId: "acct-1",
    deviceId: "mac-host-1",
    createdAt: "2026-03-17T05:00:00.000Z"
  });

  assert.equal(envelope.kind, "command");
  assert.equal(envelope.payload.commandType, "register_device");
  assert.equal(envelope.payload.args.platform, "mac");
  assert.match(envelope.payload.summary, /ready to register/i);
});

test("mac host registration creates the first device record", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  const registration = await registerMacHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: () => "2026-03-17T05:10:00.000Z"
  });
  const html = renderMacHostRegistration({
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    registration
  });

  assert.equal(registration.status, "registered");
  assert.equal(registration.syncSnapshot.devices.length, 1);
  assert.match(html, /Host registration is complete/);
  assert.match(html, /Front Desk Mac/);
});

test("mac host registration refreshes an existing device record", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  await registerMacHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: () => "2026-03-17T05:10:00.000Z"
  });

  const registration = await registerMacHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: () => "2026-03-17T05:12:00.000Z"
  });

  assert.equal(registration.status, "refreshed");
  assert.equal(registration.syncSnapshot.devices[0].updatedAt, "2026-03-17T05:12:00.000Z");
  assert.match(registration.result.title, /refreshed/i);
});

test("mac host registration falls back to a friendly offline retry", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  const registration = await registerMacHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    networkState: "offline"
  });

  assert.equal(registration.status, "retrying");
  assert.match(registration.result.title, /will retry/i);
  assert.match(registration.result.nextStep, /signed in and online/i);
});

test("mac host registration can persist the device through a real writer hook", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const writes = [];

  const registration = await registerMacHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: () => "2026-03-17T05:10:00.000Z",
    persistDevice: async ({ accountId, device }) => {
      writes.push({ accountId, device });
    }
  });

  assert.equal(registration.status, "registered");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].accountId, "acct-1");
  assert.equal(writes[0].device.deviceId, "mac-host-1");
});

test("mac host presence heartbeat refreshes persisted online state", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const writes = [];

  await syncMacHostPresence({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    lifecycle: "start",
    now: () => "2026-03-17T05:10:00.000Z",
    persistDevice: async ({ accountId, device }) => {
      writes.push({ accountId, device });
    }
  });

  const heartbeat = await syncMacHostPresence({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    lifecycle: "heartbeat",
    currentQueueItemId: "queue-1",
    currentSessionId: "session-1",
    now: () => "2026-03-17T05:12:00.000Z",
    persistDevice: async ({ accountId, device }) => {
      writes.push({ accountId, device });
    }
  });

  assert.equal(heartbeat.status, "heartbeat");
  assert.equal(writes.length, 2);
  assert.equal(writes[1].accountId, "acct-1");
  assert.equal(writes[1].device.online, true);
  assert.equal(writes[1].device.currentQueueItemId, "queue-1");
  assert.equal(writes[1].device.currentSessionId, "session-1");
  assert.equal(writes[1].device.lastHeartbeatAt, "2026-03-17T05:12:00.000Z");
});

test("mac host registration shows blocked access when persistence is rejected", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  const registration = await registerMacHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    persistDevice: async () => {
      throw Object.assign(new Error("permission-denied"), {
        code: "permission-denied"
      });
    }
  });

  assert.equal(registration.status, "blocked");
  assert.match(registration.result.title, /access is still blocked/i);
});

test("mac host presence runtime surfaces offline retry state clearly", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const runtime = createMacHostPresenceRuntime({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: (() => {
      const timestamps = [
        "2026-03-17T05:10:00.000Z",
        "2026-03-17T05:11:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T05:12:00.000Z";
    })(),
    persistDevice: async () => {}
  });

  await runtime.start();
  const offline = runtime.handleDisconnect({
    currentSessionId: "session-1"
  });
  const html = renderMacHostRegistration({
    registration: offline
  });

  assert.equal(offline.status, "retrying");
  assert.equal(offline.device.online, false);
  assert.equal(offline.device.status, "connecting");
  assert.equal(runtime.getState().device.currentSessionId, "session-1");
  assert.match(offline.result.title, /will reconnect/i);
  assert.match(html, /waiting for retry/i);
});

test("mac host presence runtime can adopt a stale persisted device state clearly", () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const runtime = createMacHostPresenceRuntime({
    syncEngine,
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    persistDevice: async () => {}
  });

  const stalePresence = runtime.applyPersistedDevice({
    deviceId: "mac-host-1",
    ownerUid: "acct-1",
    platform: "mac",
    label: "Front Desk Mac",
    agentVersion: "0.0.0",
    status: "needs_attention",
    preferredPromptMode: "guided",
    currentQueueItemId: null,
    currentSessionId: null,
    online: false,
    lastHeartbeatAt: "2026-03-17T05:00:00.000Z",
    createdAt: "2026-03-17T05:00:00.000Z",
    updatedAt: "2026-03-17T05:10:00.000Z"
  });
  const html = renderMacHostRegistration({
    registration: stalePresence
  });

  assert.equal(stalePresence.status, "needs_attention");
  assert.equal(runtime.getState().device.status, "needs_attention");
  assert.match(stalePresence.result.title, /needs attention/i);
  assert.match(html, /needs attention/i);
});

test("mac permissions check shows full-access state clearly", () => {
  const evaluation = checkMacHostPermissions({
    checks: {
      screen: true,
      input: true
    }
  });
  const html = renderMacPermissionsCheck({
    device: {
      label: "Front Desk Mac"
    },
    checks: {
      screen: true,
      input: true
    }
  });

  assert.equal(evaluation.state, "allowed");
  assert.match(html, /Full control is on for this device/);
  assert.match(html, /Full access is on by default for the owner/);
});

test("mac permissions check shows partial-access state clearly", () => {
  const evaluation = checkMacHostPermissions({
    checks: {
      screen: true,
      input: true,
      file_browser: false
    }
  });
  const html = renderMacPermissionsCheck({
    checks: {
      screen: true,
      input: true,
      file_browser: false
    }
  });

  assert.equal(evaluation.state, "degraded");
  assert.match(html, /Full control is on, with a few limits/);
  assert.match(html, /File browser/);
  assert.match(html, /limited/);
});

test("mac permissions check shows blocked state clearly", () => {
  const evaluation = checkMacHostPermissions({
    checks: {
      screen: false
    }
  });
  const html = renderMacPermissionsCheck({
    checks: {
      screen: false
    }
  });

  assert.equal(evaluation.state, "blocked");
  assert.match(html, /still needs permission/);
  assert.match(html, /Screen capture/);
  assert.match(html, /needs permission/);
});

test("mac native capture capability reports ready state clearly", () => {
  const capability = detectMacCaptureCapability({
    checks: {
      screen: true
    },
    platform: "darwin",
    probeNativeCapture: () => ({
      available: true,
      driver: "screencapture",
      displayCapture: true,
      windowCapture: true,
      frameFormat: "jpeg"
    })
  });

  assert.equal(capability.state, "ready");
  assert.equal(capability.ok, true);
  assert.equal(capability.driver, "screencapture");
  assert.match(capability.result.title, /capture is ready/i);
});

test("mac native capture capability stays blocked when screen permission is missing", () => {
  const capability = detectMacCaptureCapability({
    checks: {
      screen: false
    },
    platform: "darwin",
    probeNativeCapture: () => ({
      available: true
    })
  });

  assert.equal(capability.state, "blocked");
  assert.equal(capability.ok, false);
  assert.match(capability.result.message, /screen capture permission/i);
});

test("mac native capture capability reports unavailable runtime state clearly", () => {
  const capability = detectMacCaptureCapability({
    checks: {
      screen: true
    },
    platform: "linux",
    probeNativeCapture: () => ({
      available: false
    })
  });

  assert.equal(capability.state, "unavailable");
  assert.equal(capability.ok, false);
  assert.match(capability.result.title, /unavailable/i);
});

test("mac frame capture returns bounded frame metadata", async () => {
  const frame = await captureMacSessionFrame({
    sessionId: "stream-frame-1",
    outputPath: "/tmp/deskpilot-mac-frame-1.jpg",
    now: () => "2026-03-17T05:25:00.000Z",
    captureFrame: async ({ sessionId, outputPath, capturedAt }) => ({
      frameId: `${sessionId}-frame-1`,
      localPath: outputPath,
      contentType: "image/jpeg",
      sizeBytes: 4096,
      width: 1440,
      height: 900,
      source: "test-capture"
    })
  });

  assert.equal(frame.frameId, "stream-frame-1-frame-1");
  assert.equal(frame.localPath, "/tmp/deskpilot-mac-frame-1.jpg");
  assert.equal(frame.sizeBytes, 4096);
  assert.equal(frame.width, 1440);
  assert.equal(frame.height, 900);
});

test("mac frame pipeline captures the first frame when the session starts", async () => {
  const pipeline = createMacSessionFramePipeline({
    sessionId: "stream-frame-2",
    captureCapability: detectMacCaptureCapability({
      checks: {
        screen: true
      },
      platform: "darwin",
      probeNativeCapture: () => ({
        available: true,
        driver: "screencapture"
      })
    }),
    now: () => "2026-03-17T05:26:00.000Z",
    captureFrame: async ({ outputPath }) => ({
      localPath: outputPath,
      contentType: "image/jpeg",
      sizeBytes: 2048,
      source: "test-capture"
    })
  });

  const frameState = await pipeline.start();

  assert.equal(frameState.state, "ready");
  assert.equal(frameState.active, true);
  assert.equal(frameState.lastFrame.sizeBytes, 2048);
  assert.match(frameState.result.title, /frame is ready/i);
});

test("mac frame pipeline surfaces capture failures plainly", async () => {
  const pipeline = createMacSessionFramePipeline({
    sessionId: "stream-frame-3",
    captureCapability: detectMacCaptureCapability({
      checks: {
        screen: true
      },
      platform: "darwin",
      probeNativeCapture: () => ({
        available: true,
        driver: "screencapture"
      })
    }),
    captureFrame: async () => {
      throw new Error("capture failed");
    }
  });

  const frameState = await pipeline.start();

  assert.equal(frameState.state, "error");
  assert.equal(frameState.active, true);
  assert.match(frameState.result.title, /needs another try/i);
});

test("mac streaming base can announce screen readiness through persisted session state", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createMacHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: (() => {
      const timestamps = [
        "2026-03-17T05:30:00.000Z",
        "2026-03-17T05:31:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T05:32:00.000Z";
    })(),
    persistDevice: async () => {}
  });

  await presenceRuntime.start();
  const streamState = await startMacScreenStream({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-1",
    probeNativeCapture: () => ({
      available: true,
      driver: "screencapture",
      displayCapture: true,
      windowCapture: true,
      frameFormat: "jpeg"
    })
  });
  const html = renderMacStreamingShell({
    device: {
      label: "Front Desk Mac"
    },
    streamState
  });

  assert.equal(streamState.state, "active");
  assert.equal(streamState.ok, true);
  assert.equal(streamState.captureCapability.state, "ready");
  assert.equal(streamState.presence.device.currentSessionId, "stream-1");
  assert.equal(sessions.get("acct-1:stream-1").status, "active");
  assert.match(html, /Screen stream is ready/);
  assert.match(html, /Native capture/);
  assert.match(html, /ready via screencapture/);
  assert.match(html, /online and ready/);
});

test("mac streaming base can stop a persisted stream cleanly", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createMacHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: (() => {
      const timestamps = [
        "2026-03-17T05:40:00.000Z",
        "2026-03-17T05:41:00.000Z",
        "2026-03-17T05:42:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T05:43:00.000Z";
    })(),
    persistDevice: async () => {}
  });

  await presenceRuntime.start();
  await startMacScreenStream({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-2"
  });

  const streamState = await stopMacScreenStream({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    sessionId: "stream-2"
  });

  assert.equal(streamState.state, "stopped");
  assert.equal(streamState.ok, true);
  assert.equal(streamState.presence.device.currentSessionId, null);
  assert.equal(sessions.get("acct-1:stream-2").status, "completed");
  assert.match(streamState.result.title, /stopped/i);
});

test("mac streaming base shows persisted signaling disconnects plainly", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createMacHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: (() => {
      const timestamps = [
        "2026-03-17T05:50:00.000Z",
        "2026-03-17T05:51:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T05:52:00.000Z";
    })(),
    persistDevice: async () => {}
  });

  await presenceRuntime.start();
  await startMacScreenStream({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-3"
  });

  const streamState = await handleMacStreamDisconnect({
    signalingService,
    presenceRuntime,
    accountId: "acct-1",
    sessionId: "stream-3"
  });
  const html = renderMacStreamingShell({
    streamState
  });

  assert.equal(streamState.state, "reconnecting");
  assert.equal(streamState.ok, false);
  assert.equal(streamState.presence.device.status, "connecting");
  assert.equal(sessions.get("acct-1:stream-3").status, "reconnecting");
  assert.match(html, /Stream connection was lost/);
  assert.match(html, /reconnecting/);
});

test("mac live session runtime keeps start reconnect and stop coherent", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createMacHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: (() => {
      const timestamps = [
        "2026-03-17T06:00:00.000Z",
        "2026-03-17T06:01:00.000Z",
        "2026-03-17T06:02:00.000Z",
        "2026-03-17T06:03:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T06:04:00.000Z";
    })(),
    persistDevice: async () => {}
  });
  const runtime = createMacLiveSessionRuntime({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-4",
    probeNativeInput: () => ({
      driver: "cliclick",
      pointer: true,
      keyboard: true,
      scroll: true
    }),
    framePipeline: createMacSessionFramePipeline({
      sessionId: "stream-4",
      captureCapability: detectMacCaptureCapability({
        checks: {
          screen: true
        },
        platform: "darwin",
        probeNativeCapture: () => ({
          available: true,
          driver: "screencapture"
        })
      }),
      captureFrame: async () => ({
        localPath: "/tmp/stream-4.jpg",
        contentType: "image/jpeg",
        sizeBytes: 1024,
        source: "test-capture"
      })
    })
  });

  await presenceRuntime.start();
  const started = await runtime.start();
  const startedHtml = renderMacStreamingShell({
    streamState: started
  });
  const reconnecting = await runtime.reconnect();
  const stopped = await runtime.stop();

  assert.equal(started.state, "active");
  assert.equal(started.frameState.state, "ready");
  assert.equal(started.qualityLabel, "balanced");
  assert.equal(started.controlState, "control_ready");
  assert.equal(started.session.captureState, "live");
  assert.equal(started.session.controlState, "control_ready");
  assert.match(startedHtml, /Session quality/);
  assert.match(startedHtml, /Control mode/);
  assert.equal(reconnecting.state, "reconnecting");
  assert.equal(reconnecting.frameState.state, "stopped");
  assert.equal(reconnecting.qualityLabel, "recovering");
  assert.equal(stopped.state, "stopped");
  assert.equal(stopped.frameState.state, "stopped");
  assert.equal(stopped.qualityLabel, "stopped");
  assert.equal(runtime.getState().state, "stopped");
  assert.equal(sessions.get("acct-1:stream-4").status, "completed");
});

test("mac live session runtime can recover a persisted reconnecting session on startup", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createMacHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    persistDevice: async () => {}
  });
  const runtime = createMacLiveSessionRuntime({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-recover-1"
  });

  sessions.set("acct-1:stream-recover-1", {
    sessionId: "stream-recover-1",
    ownerUid: "acct-1",
    queueItemId: "queue-1",
    deviceId: "mac-host-1",
    status: "reconnecting",
    mode: "remote_control",
    title: "Front Desk recovery",
    previewMessage: "DeskPilot is restoring the stream.",
    errorCode: "signal_connection_lost",
    errorMessage: "DeskPilot is retrying the stream.",
    startedAt: "2026-03-17T06:00:00.000Z",
    endedAt: null,
    lastSignalAt: "2026-03-17T06:01:00.000Z",
    updatedAt: "2026-03-17T06:01:00.000Z"
  });

  const recovered = await runtime.start();

  assert.equal(recovered.state, "reconnecting");
  assert.match(recovered.result.title, /recovering/i);
  assert.equal(recovered.presence.device.currentSessionId, "stream-recover-1");
  assert.equal(sessions.get("acct-1:stream-recover-1").status, "reconnecting");
});

test("mac live session runtime can panic disconnect a live session safely", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createMacHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "mac-host-1",
    deviceLabel: "Front Desk Mac",
    now: (() => {
      const timestamps = [
        "2026-03-17T06:30:00.000Z",
        "2026-03-17T06:31:00.000Z",
        "2026-03-17T06:32:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T06:33:00.000Z";
    })(),
    persistDevice: async () => {}
  });
  const runtime = createMacLiveSessionRuntime({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-panic-1"
  });

  await presenceRuntime.start();
  await runtime.start();
  const panicStopped = await runtime.panicDisconnect();

  assert.equal(panicStopped.state, "stopped");
  assert.match(panicStopped.result.title, /for safety/i);
  assert.equal(panicStopped.presence.device.currentSessionId, null);
  assert.equal(sessions.get("acct-1:stream-panic-1").status, "completed");
});

test("mac input control accepts bounded input when permission allows it", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const streamState = await startMacScreenStream({
    signalingService,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-5"
  });

  const inputState = applyMacInputEvent({
    checks: {
      screen: true,
      input: true
    },
    streamState,
    inputCapability: detectMacInputCapability({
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
    }),
    applyNativeInput: () => {},
    event: {
      action: "pointer_move",
      x: 120,
      y: 80
    }
  });
  const html = renderMacInputControlShell({
    streamState,
    inputState
  });

  assert.equal(inputState.ok, true);
  assert.equal(inputState.state, "allowed");
  assert.match(html, /Pointer moved to 120, 80/);
});

test("mac native input capability reports limited keyboard-only support clearly", () => {
  const capability = detectMacInputCapability({
    checks: {
      screen: true,
      input: true
    },
    platform: "darwin",
    probeNativeInput: () => ({
      driver: "osascript",
      pointer: false,
      keyboard: true,
      scroll: false
    })
  });

  assert.equal(capability.state, "limited");
  assert.equal(capability.ok, true);
  assert.match(capability.result.title, /partly ready/i);
});

test("mac input control stays blocked when input permission is denied", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const streamState = await startMacScreenStream({
    signalingService,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-6"
  });

  const inputState = checkMacInputControl({
    checks: {
      screen: true,
      input: false
    },
    streamState
  });

  assert.equal(inputState.ok, false);
  assert.equal(inputState.state, "blocked");
  assert.match(inputState.result.title, /still needs permission/i);
});

test("mac input control blocks unsupported pointer actions when only keyboard support exists", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const streamState = await startMacScreenStream({
    signalingService,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-unsupported-1"
  });

  const inputState = applyMacInputEvent({
    checks: {
      screen: true,
      input: true
    },
    streamState,
    inputCapability: detectMacInputCapability({
      checks: {
        screen: true,
        input: true
      },
      platform: "darwin",
      probeNativeInput: () => ({
        driver: "osascript",
        pointer: false,
        keyboard: true,
        scroll: false
      })
    }),
    event: {
      action: "pointer_move",
      x: 10,
      y: 10
    }
  });

  assert.equal(inputState.state, "unsupported");
  assert.match(inputState.result.message, /pointer helper/i);
});

test("mac input control surfaces revoked permission clearly", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const streamState = await startMacScreenStream({
    signalingService,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "stream-7"
  });

  const inputState = applyMacInputEvent({
    checks: {
      screen: true,
      input: false
    },
    streamState,
    previousInputState: "allowed",
    event: {
      action: "key_down",
      key: "A"
    }
  });

  assert.equal(inputState.ok, false);
  assert.equal(inputState.state, "revoked");
  assert.match(inputState.result.title, /turned off/i);
  assert.match(inputState.result.nextStep, /allow input control/i);
});

test("mac file browsing allows paths inside safe roots", () => {
  const result = evaluateMacBrowsePath({
    rootPaths: ["/Users/agent/Documents", "/Users/agent/Desktop"],
    targetPath: "/Users/agent/Documents/project-notes",
    checks: {
      file_browser: true
    }
  });

  assert.equal(result.allowed, true);
  assert.match(result.result.title, /ready to browse/i);
});

test("mac file browsing blocks paths outside safe roots", () => {
  const result = evaluateMacBrowsePath({
    rootPaths: ["/Users/agent/Documents"],
    targetPath: "/Users/agent/Downloads",
    checks: {
      file_browser: true
    }
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "path_blocked");
  assert.match(result.result.title, /not available for browsing/i);
});

test("mac file browsing blocks traversal attempts", () => {
  const result = evaluateMacBrowsePath({
    rootPaths: ["/Users/agent/Documents"],
    targetPath: "/Users/agent/Documents/../../Secrets",
    checks: {
      file_browser: true
    }
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "traversal_blocked");
  assert.match(result.result.message, /outside the allowed folders/i);
});

test("mac upload paths stay owner-scoped", () => {
  const target = createMacUploadTarget({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    relativePath: "captures/screen.png"
  });

  assert.equal(target.allowed, true);
  assert.equal(target.path, "accounts/acct-1/uploads/mac-host-1/captures/screen.png");
});

test("mac upload metadata persists through the owner-scoped writer", async () => {
  const writes = [];

  const persisted = await persistMacUploadMetadata({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    relativePath: "captures/screen.png",
    contentType: "image/png",
    sizeBytes: 2048,
    now: () => "2026-03-17T06:10:00.000Z",
    writeUpload: async (upload) => {
      writes.push(upload);
    }
  });

  assert.equal(persisted.ok, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].uploadKind, "upload");
  assert.equal(writes[0].path, "accounts/acct-1/uploads/mac-host-1/captures/screen.png");
});

test("mac upload paths block cross-account writes", () => {
  const target = createMacUploadTarget({
    authenticatedAccountId: "acct-2",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    relativePath: "captures/screen.png"
  });

  assert.equal(target.allowed, false);
  assert.match(target.result.title, /different account/i);
});

test("mac artifact paths block invalid relative paths", () => {
  const target = createMacArtifactPath({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    sessionId: "session-1",
    relativePath: "../secrets.txt"
  });

  assert.equal(target.allowed, false);
  assert.match(target.result.title, /not allowed/i);
});

test("mac artifact metadata persists and streaming shell keeps the file label safe", async () => {
  const writes = [];

  const persisted = await persistMacArtifactMetadata({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "session-1",
    queueItemId: "queue-1",
    relativePath: "captures/after-fix.png",
    contentType: "image/png",
    sizeBytes: 4096,
    now: () => "2026-03-17T06:11:00.000Z",
    writeUpload: async (upload) => {
      writes.push(upload);
    }
  });
  const html = renderMacStreamingShell({
    device: {
      deviceId: "mac-host-1",
      label: "Front Desk Mac"
    },
    uploads: [persisted.upload]
  });

  assert.equal(persisted.ok, true);
  assert.equal(writes[0].uploadKind, "artifact");
  assert.match(html, /Latest saved file/);
  assert.match(html, /after-fix\.png/);
  assert.doesNotMatch(html, /accounts\/acct-1\/artifacts/i);
});

test("mac realtime transport runtime streams repeated frames through the signaling transport lane", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const started = await signalingService.start();
  const fakeWebRtc = createFakeWebRtcHarness();
  fakeWebRtc.setStats(new Map([
    ["candidate-pair", {
      id: "candidate-pair",
      type: "candidate-pair",
      nominated: true,
      currentRoundTripTime: 0.32,
      availableOutgoingBitrate: 420000
    }],
    ["outbound-rtp", {
      id: "outbound-rtp",
      type: "outbound-rtp",
      kind: "video",
      packetsSent: 120,
      packetsLost: 12
    }]
  ]));
  let captureCount = 0;
  const framePipeline = {
    async start() {
      captureCount += 1;
      return createFrameState(captureCount);
    },
    async capture() {
      captureCount += 1;
      return createFrameState(captureCount);
    },
    stop() {
      return createFrameState(captureCount);
    }
  };

  try {
    const transportRuntime = createMacRealtimeTransportRuntime({
      transportOrigin: `http://127.0.0.1:${started.port}`,
      signalingService,
      authenticatedAccountId: "acct-1",
      accountId: "acct-1",
      deviceId: "mac-host-1",
      sessionId: "mac-transport-1",
      checks: {
        screen: true,
        input: true
      },
      probeNativeCapture: () => ({
        available: true,
        driver: "test-capture",
        frameFormat: "jpeg"
      }),
      probeNativeInput: () => ({
        driver: "test-input",
        pointer: true,
        keyboard: true,
        scroll: true
      }),
      createPeerConnection: fakeWebRtc.createPeerConnection,
      createSessionDescription: fakeWebRtc.createSessionDescription,
      createIceCandidate: fakeWebRtc.createIceCandidate,
      createVideoSource: fakeWebRtc.createVideoSource,
      decodeVideoFrame: () => ({
        width: 2,
        height: 2,
        data: new Uint8ClampedArray(6)
      }),
      applyNativeInput: () => {},
      framePipeline,
      metricsIntervalMs: 10,
      readFrameFile: () => TINY_PNG_BUFFER
    });

    const startedRuntime = await transportRuntime.start();
    const viewer = new WebSocket(createTransportUrl({
      origin: `http://127.0.0.1:${started.port}`,
      accountId: "acct-1",
      sessionId: "mac-transport-1",
      role: "viewer",
      authenticatedAccountId: "acct-1"
    }));

    await waitForSocketMessage(viewer, "transport_ready");
    const offer = await waitForSocketMessage(viewer, "transport_signal");
    viewer.send(JSON.stringify(createTransportMessage({
      type: "transport_quality",
      body: {
        sessionId: "mac-transport-1",
        qualityMode: "low"
      }
    })));
    await waitForQualityMode(() => transportRuntime.getState().qualityMode, "low");
    await waitForAdaptiveTier(() => transportRuntime.getState().transportProfile?.adaptiveTier, "degraded");
    viewer.send(JSON.stringify(createTransportMessage({
      type: "transport_input",
      body: {
        sessionId: "mac-transport-1",
        event: {
          action: "key_down",
          x: null,
          y: null,
          deltaX: null,
          deltaY: null,
          key: "A"
        }
      }
    })));
    await waitForInputState(() => transportRuntime.getState().lastInputState);

    assert.equal(startedRuntime.transportState, "live");
    assert.equal(offer.body.signalType, "offer");
    assert.ok(captureCount >= 1);
    assert.equal(transportRuntime.getState().webrtcState, "connected");
    assert.equal(transportRuntime.getState().qualityMode, "low");
    assert.equal(transportRuntime.getState().transportProfile?.adaptiveTier, "degraded");
    assert.ok((transportRuntime.getState().transportProfile?.resolutionScale || 0) > 2);
    assert.equal(transportRuntime.getState().lastInputState?.ok, true);

    viewer.close();
    await transportRuntime.stop();
  } finally {
    await started.close();
  }
});

test("mac realtime transport runtime renegotiates after a failed peer while the viewer stays connected", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const started = await signalingService.start();
  const fakeWebRtc = createFakeWebRtcHarness();
  let captureCount = 0;

  try {
    const transportRuntime = createMacRealtimeTransportRuntime({
      transportOrigin: `http://127.0.0.1:${started.port}`,
      signalingService,
      authenticatedAccountId: "acct-1",
      accountId: "acct-1",
      deviceId: "mac-host-1",
      sessionId: "mac-transport-retry-1",
      checks: {
        screen: true,
        input: true
      },
      probeNativeCapture: () => ({
        available: true,
        driver: "test-capture",
        frameFormat: "jpeg"
      }),
      probeNativeInput: () => ({
        driver: "test-input",
        pointer: true,
        keyboard: true,
        scroll: true
      }),
      createPeerConnection: fakeWebRtc.createPeerConnection,
      createSessionDescription: fakeWebRtc.createSessionDescription,
      createIceCandidate: fakeWebRtc.createIceCandidate,
      createVideoSource: fakeWebRtc.createVideoSource,
      decodeVideoFrame: () => ({
        width: 2,
        height: 2,
        data: new Uint8ClampedArray(6)
      }),
      applyNativeInput: () => {},
      framePipeline: {
        async start() {
          captureCount += 1;
          return createFrameState(captureCount);
        },
        async capture() {
          captureCount += 1;
          return createFrameState(captureCount);
        },
        stop() {
          return createFrameState(captureCount);
        }
      },
      metricsIntervalMs: 10,
      readFrameFile: () => TINY_PNG_BUFFER
    });

    await transportRuntime.start();
    const viewer = new WebSocket(createTransportUrl({
      origin: `http://127.0.0.1:${started.port}`,
      accountId: "acct-1",
      sessionId: "mac-transport-retry-1",
      role: "viewer",
      authenticatedAccountId: "acct-1"
    }));
    const recordedMessages = [];
    viewer.on("message", (buffer) => {
      recordedMessages.push(JSON.parse(buffer.toString("utf8")));
    });

    await waitForSocketMessage(viewer, "transport_ready");
    const initialOffer = await waitForRecordedSocketMessage(
      recordedMessages,
      (message) => message.type === "transport_signal",
      "mac initial transport offer"
    );
    assert.equal(fakeWebRtc.connectionCount(), 1);

    fakeWebRtc.failLatestConnection();

    await waitForConnectionCount(() => fakeWebRtc.connectionCount(), 2);
    const nextOffer = await waitForRecordedSocketMessage(
      recordedMessages,
      (message) => message.type === "transport_signal"
        && (message.body?.signalSequence || 0) > (initialOffer.body?.signalSequence || 0),
      "mac renegotiated transport offer"
    );
    assert.equal(nextOffer.body.signalType, "offer");
    assert.equal(transportRuntime.getState().viewerCount, 1);

    viewer.close();
    await transportRuntime.stop();
  } finally {
    await started.close();
  }
});

test("mac realtime transport runtime resumes a reconnecting stream when host transport becomes live again", async () => {
  const socket = new FakeTransportSocket();
  let resumeCalls = 0;
  const liveSessionRuntime = {
    async start() {
      return {
        ok: true,
        state: "active",
        captureCapability: {
          state: "ready",
          ok: true,
          driver: "test-capture"
        },
        frameState: createFrameState(1),
        result: {
          kind: "success",
          title: "Mac session live",
          message: "The Mac session is live.",
          nextStep: "Keep the viewer open.",
          details: []
        }
      };
    },
    async resume() {
      resumeCalls += 1;
      return {
        ok: true,
        state: "active",
        captureCapability: {
          state: "ready",
          ok: true,
          driver: "test-capture"
        },
        frameState: createFrameState(2),
        result: {
          kind: "success",
          title: "Mac session resumed",
          message: "The Mac session resumed after reconnecting.",
          nextStep: "Keep the viewer open.",
          details: []
        }
      };
    },
    async stop() {
      return {
        ok: true,
        state: "stopped",
        result: {
          kind: "success",
          title: "Mac session stopped",
          message: "The Mac session stopped cleanly.",
          nextStep: "Start a new session when you are ready.",
          details: []
        }
      };
    }
  };
  const transportRuntime = createMacRealtimeTransportRuntime({
    transportOrigin: "http://127.0.0.1:8787",
    signalingService: {},
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-host-1",
    sessionId: "mac-transport-resume-1",
    checks: {
      screen: true,
      input: true
    },
    liveSessionRuntime,
    framePipeline: {
      async start() {
        return createFrameState(1);
      },
      async capture() {
        return createFrameState(2);
      },
      stop() {
        return createFrameState(2);
      }
    },
    createSocket: () => socket,
    metricsIntervalMs: 10,
    readFrameFile: () => TINY_PNG_BUFFER
  });

  await transportRuntime.start();
  await waitForSocketOpen(() => transportRuntime.getState().socketState);

  transportRuntime.getState().streamState.state = "reconnecting";
  socket.emitTransportMessage({
    type: "transport_status",
    body: {
      sessionId: "mac-transport-resume-1",
      hostConnected: true,
      requestedTransport: "webrtc",
      activeTransport: "webrtc",
      viewerCount: 1
    }
  });

  await waitForCondition(
    () => transportRuntime.getState().streamState?.state === "active" && resumeCalls === 1,
    "mac transport runtime to resume after host reconnect"
  );
  assert.equal(transportRuntime.getState().transportState, "live");

  await transportRuntime.stop();
});

test("mac desktop shell app exposes a thin product-shell manifest", () => {
  const shellApp = createMacDesktopShellApp({
    stage: "ready",
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    device: {
      deviceId: "mac-host-1",
      label: "Front Desk Mac",
      status: "online"
    },
    presence: {
      status: "online",
      device: {
        deviceId: "mac-host-1",
        label: "Front Desk Mac",
        status: "online"
      }
    },
    streamState: {
      state: "active"
    },
    background: {
      enabled: true,
      startHidden: true
    }
  });

  assert.equal(shellApp.appId, "deskpilot.desktop.mac");
  assert.equal(shellApp.platform, "mac");
  assert.equal(shellApp.stage, "ready");
  assert.equal(shellApp.window.minWidth, 920);
  assert.equal(shellApp.tray.supported, true);
  assert.equal(shellApp.launch.closeBehavior, "hide_to_background");
  assert.match(shellApp.html, /deskpilot-mac-product-shell/);
  assert.match(shellApp.html, /A calm host shell that keeps this Mac connected/);
});

test("mac desktop shell screens stay plain-English across setup states", () => {
  const welcome = renderMacDesktopWelcomeScreen();
  const auth = renderMacDesktopAuthFlow({
    auth: {
      email: "owner-at-example.com"
    }
  });
  const onboarding = renderMacDesktopOnboardingWizard({
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    auth: {
      state: "signed_in"
    },
    onboarding: {
      deviceName: "Front Desk Mac"
    },
    checks: {
      screen: false,
      input: false
    },
    background: {
      enabled: true
    }
  });
  const permissions = renderMacDesktopPermissionGuide({
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    device: {
      deviceId: "mac-host-1",
      label: "Front Desk Mac",
      status: "online"
    },
    checks: {
      screen: true,
      input: true,
      file_browser: true,
      clipboard: true,
      microphone: true
    },
    platform: "darwin"
  });
  const ready = renderMacDesktopReadyState({
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    presence: {
      status: "online",
      device: {
        deviceId: "mac-host-1",
        label: "Front Desk Mac",
        status: "online"
      }
    },
    streamState: {
      state: "active"
    },
    checks: {
      screen: true,
      input: true,
      file_browser: true,
      clipboard: true,
      microphone: true
    }
  });
  const background = renderMacDesktopBackgroundMode({
    background: {
      enabled: true,
      startHidden: true
    }
  });
  const backgroundShell = renderMacDesktopShellApp({
    stage: "background",
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    device: {
      deviceId: "mac-host-1",
      label: "Front Desk Mac",
      status: "online"
    },
    checks: {
      screen: true,
      input: true,
      file_browser: true,
      clipboard: true,
      microphone: true
    },
    background: {
      enabled: true,
      previewOnly: true
    }
  });

  assert.match(welcome, /Set up this Mac once, then let DeskPilot keep it ready/);
  assert.match(auth, /Add a valid DeskPilot account email/);
  assert.match(onboarding, /A short setup path gets this Mac ready/);
  assert.match(permissions, /Review permissions for Front Desk Mac/);
  assert.match(permissions, /Full access is on by default for the owner/);
  assert.match(ready, /DeskPilot is ready on this Mac/);
  assert.match(ready, /Host status: online and ready/);
  assert.match(background, /menu bar/i);
  assert.match(backgroundShell, /data-stage="background"/);
});

function createFrameState(sequence) {
  return {
    state: "ready",
    active: true,
    captureCapability: {
      state: "ready",
      ok: true,
      driver: "test-capture"
    },
    lastFrame: {
      frameId: `mac-frame-${sequence}`,
      capturedAt: `2026-03-18T08:00:0${sequence}.000Z`,
      localPath: `/tmp/mac-frame-${sequence}.png`,
      contentType: "image/png",
      sizeBytes: 32 + sequence,
      width: 2,
      height: 2
    },
    result: {
      kind: "success",
      title: "Frame ready",
      message: "Frame ready",
      nextStep: "Keep streaming.",
      details: []
    }
  };
}

async function waitForInputState(readInputState) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (readInputState()?.ok === true) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error("Timed out waiting for mac transport input state.");
}

async function waitForSocketOpen(readSocketState) {
  await waitForCondition(
    () => readSocketState() === "open",
    "mac transport socket to open"
  );
}

async function waitForQualityMode(readQualityMode, expectedQualityMode) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (readQualityMode() === expectedQualityMode) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for mac quality mode ${expectedQualityMode}.`);
}

async function waitForAdaptiveTier(readAdaptiveTier, expectedAdaptiveTier) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (readAdaptiveTier() === expectedAdaptiveTier) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for mac adaptive tier ${expectedAdaptiveTier}.`);
}

async function waitForConnectionCount(readCount, expectedCount) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (readCount() >= expectedCount) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for mac transport peer count ${expectedCount}.`);
}

async function waitForRecordedSocketMessage(messages, predicate, label) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const match = messages.find((message) => predicate(message));

    if (match) {
      return match;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for ${label}.`);
}

async function waitForCondition(predicate, label) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for ${label}.`);
}

class FakeTransportSocket extends EventEmitter {
  constructor() {
    super();
    this.readyState = WebSocket.CONNECTING;
    this.sentMessages = [];
    setTimeout(() => {
      this.readyState = WebSocket.OPEN;
      this.emit("open");
    }, 0);
  }

  send(payload) {
    this.sentMessages.push(JSON.parse(payload));
  }

  close() {
    if (this.readyState === WebSocket.CLOSED || this.readyState === WebSocket.CLOSING) {
      return;
    }

    this.readyState = WebSocket.CLOSING;
    setTimeout(() => {
      this.readyState = WebSocket.CLOSED;
      this.emit("close");
    }, 0);
  }

  emitTransportMessage(message) {
    this.emit("message", Buffer.from(JSON.stringify(createTransportMessage(message))));
  }
}
