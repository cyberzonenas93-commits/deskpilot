import assert from "node:assert/strict";
import test from "node:test";
import pngPackage from "pngjs";
import { WebSocket } from "ws";

import { createTransportMessage, createTransportUrl } from "../../../packages/protocol/src/index.js";
import { createSignalingService } from "../../../services/signaling/src/index.js";
import { createSyncEngine } from "../../../packages/sync-engine/src/index.js";

import {
  applyWindowsInputEvent,
  checkWindowsInputControl,
  captureWindowsSessionFrame,
  createWindowsArtifactPath,
  createWindowsDesktopShellApp,
  createWindowsHostBootEnvelope,
  createWindowsLiveSessionRuntime,
  createWindowsRealtimeTransportRuntime,
  createWindowsHostPresenceRuntime,
  createWindowsSessionFramePipeline,
  createWindowsUploadTarget,
  detectWindowsCaptureCapability,
  detectWindowsInputCapability,
  evaluateWindowsBrowsePath,
  handleWindowsStreamDisconnect,
  persistWindowsArtifactMetadata,
  persistWindowsUploadMetadata,
  registerWindowsHost,
  renderWindowsDesktopAuthFlow,
  renderWindowsDesktopBackgroundMode,
  renderWindowsDesktopOnboardingWizard,
  renderWindowsDesktopPermissionGuide,
  renderWindowsDesktopReadyState,
  renderWindowsDesktopShellApp,
  renderWindowsDesktopWelcomeScreen,
  renderWindowsHostRegistration,
  renderWindowsHostShell,
  renderWindowsStreamingShell,
  syncWindowsHostPresence,
  startWindowsScreenStream,
  stopWindowsScreenStream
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

test("windows host shell covers first launch clearly", () => {
  const html = renderWindowsHostShell();

  assert.match(html, /This Windows PC is ready to become a DeskPilot host/);
  assert.match(html, /Not signed in yet/);
  assert.match(html, /waiting for registration/i);
});

test("windows host shell covers signed-in launch clearly", () => {
  const html = renderWindowsHostShell({
    state: "signed_in",
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    device: {
      deviceId: "windows-host-1",
      label: "Back Office PC",
      status: "ready for setup"
    }
  });

  assert.match(html, /Host shell is signed in/);
  assert.match(html, /Support desk/);
  assert.match(html, /Back Office PC/);
  assert.match(html, /ready for setup/);
});

test("windows host boot envelope stays aligned with registration flow", () => {
  const envelope = createWindowsHostBootEnvelope({
    accountId: "acct-1",
    deviceId: "windows-host-1",
    createdAt: "2026-03-17T06:00:00.000Z"
  });

  assert.equal(envelope.kind, "command");
  assert.equal(envelope.payload.commandType, "register_device");
  assert.equal(envelope.payload.args.platform, "windows");
  assert.match(envelope.payload.summary, /ready to register/i);
});

test("windows host registration creates the first device record", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  const registration = await registerWindowsHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: () => "2026-03-17T06:10:00.000Z"
  });
  const html = renderWindowsHostRegistration({
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    registration
  });

  assert.equal(registration.status, "registered");
  assert.equal(registration.syncSnapshot.devices.length, 1);
  assert.match(html, /Windows host registration is complete/);
  assert.match(html, /Back Office PC/);
});

test("windows host registration refreshes an existing device record", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  await registerWindowsHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: () => "2026-03-17T06:10:00.000Z"
  });

  const registration = await registerWindowsHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: () => "2026-03-17T06:12:00.000Z"
  });

  assert.equal(registration.status, "refreshed");
  assert.equal(registration.syncSnapshot.devices[0].updatedAt, "2026-03-17T06:12:00.000Z");
  assert.match(registration.result.title, /refreshed/i);
});

test("windows host registration falls back to a friendly offline retry", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  const registration = await registerWindowsHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    networkState: "offline"
  });

  assert.equal(registration.status, "retrying");
  assert.match(registration.result.title, /will retry/i);
  assert.match(registration.result.nextStep, /signed in and online/i);
});

test("windows host registration can persist the device through a real writer hook", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const writes = [];

  const registration = await registerWindowsHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: () => "2026-03-17T06:10:00.000Z",
    persistDevice: async ({ accountId, device }) => {
      writes.push({ accountId, device });
    }
  });

  assert.equal(registration.status, "registered");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].accountId, "acct-1");
  assert.equal(writes[0].device.deviceId, "windows-host-1");
});

test("windows host presence heartbeat refreshes persisted online state", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const writes = [];

  await syncWindowsHostPresence({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    lifecycle: "start",
    now: () => "2026-03-17T06:10:00.000Z",
    persistDevice: async ({ accountId, device }) => {
      writes.push({ accountId, device });
    }
  });

  const heartbeat = await syncWindowsHostPresence({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    lifecycle: "heartbeat",
    currentQueueItemId: "queue-1",
    currentSessionId: "session-1",
    now: () => "2026-03-17T06:12:00.000Z",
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
  assert.equal(writes[1].device.lastHeartbeatAt, "2026-03-17T06:12:00.000Z");
});

test("windows host registration shows blocked access when persistence is rejected", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  const registration = await registerWindowsHost({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    persistDevice: async () => {
      throw Object.assign(new Error("permission-denied"), {
        code: "permission-denied"
      });
    }
  });

  assert.equal(registration.status, "blocked");
  assert.match(registration.result.title, /access is still blocked/i);
});

test("windows host presence runtime surfaces offline retry state clearly", async () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const runtime = createWindowsHostPresenceRuntime({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: (() => {
      const timestamps = [
        "2026-03-17T06:10:00.000Z",
        "2026-03-17T06:11:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T06:12:00.000Z";
    })(),
    persistDevice: async () => {}
  });

  await runtime.start();
  const offline = runtime.handleDisconnect({
    currentSessionId: "session-1"
  });
  const html = renderWindowsHostRegistration({
    registration: offline
  });

  assert.equal(offline.status, "retrying");
  assert.equal(offline.device.online, false);
  assert.equal(offline.device.status, "connecting");
  assert.equal(runtime.getState().device.currentSessionId, "session-1");
  assert.match(offline.result.title, /will reconnect/i);
  assert.match(html, /waiting for retry/i);
});

test("windows host presence runtime can adopt a stale persisted device state clearly", () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const runtime = createWindowsHostPresenceRuntime({
    syncEngine,
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    persistDevice: async () => {}
  });

  const stalePresence = runtime.applyPersistedDevice({
    deviceId: "windows-host-1",
    ownerUid: "acct-1",
    platform: "windows",
    label: "Back Office PC",
    agentVersion: "0.0.0",
    status: "needs_attention",
    preferredPromptMode: "guided",
    currentQueueItemId: null,
    currentSessionId: null,
    online: false,
    lastHeartbeatAt: "2026-03-17T06:00:00.000Z",
    createdAt: "2026-03-17T06:00:00.000Z",
    updatedAt: "2026-03-17T06:10:00.000Z"
  });
  const html = renderWindowsHostRegistration({
    registration: stalePresence
  });

  assert.equal(stalePresence.status, "needs_attention");
  assert.equal(runtime.getState().device.status, "needs_attention");
  assert.match(stalePresence.result.title, /needs attention/i);
  assert.match(html, /needs attention/i);
});

test("windows streaming base can announce screen readiness through persisted session state", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createWindowsHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: (() => {
      const timestamps = [
        "2026-03-17T06:30:00.000Z",
        "2026-03-17T06:31:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T06:32:00.000Z";
    })(),
    persistDevice: async () => {}
  });

  await presenceRuntime.start();
  const streamState = await startWindowsScreenStream({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-1",
    captureCapability: detectWindowsCaptureCapability({
      checks: {
        screen: true
      },
      platform: "win32",
      probeNativeCapture: () => ({
        available: true,
        driver: "powershell"
      })
    })
  });
  const html = renderWindowsStreamingShell({
    device: {
      label: "Back Office PC"
    },
    streamState
  });

  assert.equal(streamState.state, "active");
  assert.equal(streamState.ok, true);
  assert.equal(streamState.captureCapability.state, "ready");
  assert.equal(streamState.presence.device.currentSessionId, "stream-1");
  assert.equal(sessions.get("acct-1:stream-1").status, "active");
  assert.match(html, /Screen stream is ready/);
  assert.match(html, /online and ready/);
  assert.match(html, /Native capture/);
  assert.match(html, /ready via powershell/);
  assert.match(html, /Ready when Windows input permission is allowed/);
});

test("windows native capture capability reports ready state clearly", () => {
  const capability = detectWindowsCaptureCapability({
    checks: {
      screen: true
    },
    platform: "win32",
    probeNativeCapture: () => ({
      available: true,
      driver: "powershell",
      displayCapture: true,
      windowCapture: true
    })
  });

  assert.equal(capability.state, "ready");
  assert.equal(capability.ok, true);
  assert.match(capability.result.title, /ready/i);
});

test("windows native capture capability stays blocked when screen permission is missing", () => {
  const capability = detectWindowsCaptureCapability({
    checks: {
      screen: false
    },
    platform: "win32"
  });

  assert.equal(capability.state, "blocked");
  assert.equal(capability.ok, false);
  assert.match(capability.result.title, /needs permission/i);
});

test("windows native capture capability reports unavailable runtime state clearly", () => {
  const capability = detectWindowsCaptureCapability({
    checks: {
      screen: true
    },
    platform: "linux"
  });

  assert.equal(capability.state, "unavailable");
  assert.equal(capability.ok, false);
  assert.match(capability.result.message, /windows runtime/i);
});

test("windows frame capture returns bounded frame metadata", () => {
  const frame = captureWindowsSessionFrame({
    sessionId: "stream-frame-1",
    now: () => "2026-03-17T07:20:00.000Z",
    captureFrame: () => ({
      localPath: "C:/Temp/stream-frame-1.png",
      contentType: "image/png",
      sizeBytes: 2048,
      width: 1920,
      height: 1080,
      source: "test-capture"
    })
  });

  assert.equal(frame.sessionId, "stream-frame-1");
  assert.equal(frame.contentType, "image/png");
  assert.equal(frame.sizeBytes, 2048);
  assert.equal(frame.width, 1920);
  assert.equal(frame.source, "test-capture");
});

test("windows frame pipeline captures the first frame when the session starts", async () => {
  const framePipeline = createWindowsSessionFramePipeline({
    sessionId: "stream-frame-2",
    captureCapability: detectWindowsCaptureCapability({
      checks: {
        screen: true
      },
      platform: "win32",
      probeNativeCapture: () => ({
        available: true,
        driver: "powershell"
      })
    }),
    captureFrame: () => ({
      localPath: "C:/Temp/stream-frame-2.png",
      contentType: "image/png",
      sizeBytes: 4096,
      source: "test-capture"
    })
  });

  const frameState = await framePipeline.start();

  assert.equal(frameState.state, "ready");
  assert.equal(frameState.active, true);
  assert.equal(frameState.lastFrame.localPath, "C:/Temp/stream-frame-2.png");
});

test("windows frame pipeline surfaces capture failures plainly", async () => {
  const framePipeline = createWindowsSessionFramePipeline({
    sessionId: "stream-frame-3",
    captureCapability: detectWindowsCaptureCapability({
      checks: {
        screen: true
      },
      platform: "win32",
      probeNativeCapture: () => ({
        available: true,
        driver: "powershell"
      })
    }),
    captureFrame: () => {
      throw new Error("Windows capture test failure");
    }
  });

  const frameState = await framePipeline.start();

  assert.equal(frameState.state, "error");
  assert.match(frameState.result.message, /test failure/i);
});

test("windows streaming base can stop a persisted stream cleanly", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createWindowsHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: (() => {
      const timestamps = [
        "2026-03-17T06:40:00.000Z",
        "2026-03-17T06:41:00.000Z",
        "2026-03-17T06:42:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T06:43:00.000Z";
    })(),
    persistDevice: async () => {}
  });

  await presenceRuntime.start();
  await startWindowsScreenStream({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-2"
  });

  const streamState = await stopWindowsScreenStream({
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

test("windows streaming base shows persisted signaling disconnects plainly", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createWindowsHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: (() => {
      const timestamps = [
        "2026-03-17T06:50:00.000Z",
        "2026-03-17T06:51:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T06:52:00.000Z";
    })(),
    persistDevice: async () => {}
  });

  await presenceRuntime.start();
  await startWindowsScreenStream({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-3"
  });

  const streamState = await handleWindowsStreamDisconnect({
    signalingService,
    presenceRuntime,
    accountId: "acct-1",
    sessionId: "stream-3"
  });
  const html = renderWindowsStreamingShell({
    streamState
  });

  assert.equal(streamState.state, "reconnecting");
  assert.equal(streamState.ok, false);
  assert.equal(streamState.presence.device.status, "connecting");
  assert.equal(sessions.get("acct-1:stream-3").status, "reconnecting");
  assert.match(html, /Stream connection was lost/);
  assert.match(html, /reconnecting/);
});

test("windows live session runtime keeps start reconnect and stop coherent", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createWindowsHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: (() => {
      const timestamps = [
        "2026-03-17T07:00:00.000Z",
        "2026-03-17T07:01:00.000Z",
        "2026-03-17T07:02:00.000Z",
        "2026-03-17T07:03:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T07:04:00.000Z";
    })(),
    persistDevice: async () => {}
  });
  const runtime = createWindowsLiveSessionRuntime({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-4",
    checks: {
      platform: "win32"
    },
    probeNativeInput: () => ({
      driver: "powershell",
      pointer: true,
      keyboard: true,
      scroll: true
    }),
    framePipeline: createWindowsSessionFramePipeline({
      sessionId: "stream-4",
      captureCapability: detectWindowsCaptureCapability({
        checks: {
          screen: true
        },
        platform: "win32",
        probeNativeCapture: () => ({
          available: true,
          driver: "powershell"
        })
      }),
      captureFrame: () => ({
        localPath: "C:/Temp/stream-4.png",
        contentType: "image/png",
        sizeBytes: 1024,
        source: "test-capture"
      })
    })
  });

  await presenceRuntime.start();
  const started = await runtime.start();
  const startedHtml = renderWindowsStreamingShell({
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

test("windows live session runtime recovers a persisted interrupted session on startup", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  sessions.set("acct-1:stream-recover", {
    sessionId: "stream-recover",
    ownerUid: "acct-1",
    queueItemId: "queue-1",
    deviceId: "windows-host-1",
    status: "reconnecting",
    mode: "remote_control",
    title: "Back Office recovery",
    previewMessage: "DeskPilot is restoring the last Windows session.",
    errorCode: "signal_connection_lost",
    errorMessage: "The viewer disconnected unexpectedly.",
    startedAt: "2026-03-17T07:05:00.000Z",
    endedAt: null,
    lastSignalAt: "2026-03-17T07:06:00.000Z",
    updatedAt: "2026-03-17T07:06:00.000Z"
  });

  const presenceRuntime = createWindowsHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    persistDevice: async () => {}
  });
  const runtime = createWindowsLiveSessionRuntime({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-recover"
  });

  const recovered = await runtime.start();

  assert.equal(recovered.state, "reconnecting");
  assert.equal(recovered.ok, false);
  assert.equal(recovered.session.sessionId, "stream-recover");
  assert.equal(recovered.presence.status, "retrying");
  assert.equal(recovered.presence.device.status, "connecting");
  assert.equal(recovered.presence.device.currentSessionId, "stream-recover");
  assert.match(recovered.result.title, /recovering/i);
});

test("windows live session runtime can panic-disconnect a session safely", async () => {
  const { signalingService, sessions } = createPersistedSignalingHarness();
  const presenceRuntime = createWindowsHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    accountId: "acct-1",
    deviceId: "windows-host-1",
    deviceLabel: "Back Office PC",
    now: (() => {
      const timestamps = [
        "2026-03-17T07:10:00.000Z",
        "2026-03-17T07:11:00.000Z",
        "2026-03-17T07:12:00.000Z"
      ];

      return () => timestamps.shift() || "2026-03-17T07:13:00.000Z";
    })(),
    persistDevice: async () => {}
  });
  const runtime = createWindowsLiveSessionRuntime({
    signalingService,
    presenceRuntime,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-panic"
  });

  await presenceRuntime.start();
  await runtime.start();
  const disconnected = await runtime.panicDisconnect();

  assert.equal(disconnected.state, "stopped");
  assert.equal(disconnected.ok, true);
  assert.equal(disconnected.presence.device.currentSessionId, null);
  assert.equal(sessions.get("acct-1:stream-panic").status, "completed");
  assert.match(disconnected.result.title, /for safety/i);
  assert.match(disconnected.result.message, /recover safely/i);
});

test("windows input control accepts bounded input when permission allows it", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const streamState = await startWindowsScreenStream({
    signalingService,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-input-1",
    captureCapability: detectWindowsCaptureCapability({
      checks: {
        screen: true
      },
      platform: "win32",
      probeNativeCapture: () => ({
        available: true,
        driver: "powershell"
      })
    })
  });

  const inputState = applyWindowsInputEvent({
    checks: {
      screen: true,
      input: true
    },
    streamState,
    inputCapability: detectWindowsInputCapability({
      checks: {
        platform: "win32",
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
    }),
    applyNativeInput: () => {},
    event: {
      action: "pointer_move",
      x: 120,
      y: 80
    }
  });

  assert.equal(inputState.ok, true);
  assert.equal(inputState.state, "allowed");
  assert.match(inputState.result.message, /120, 80/);
});

test("windows native input capability reports limited keyboard-only support clearly", () => {
  const capability = detectWindowsInputCapability({
    checks: {
      screen: true,
      input: true
    },
    platform: "win32",
    probeNativeInput: () => ({
      driver: "powershell",
      pointer: false,
      keyboard: true,
      scroll: false
    })
  });

  assert.equal(capability.state, "limited");
  assert.equal(capability.ok, true);
  assert.match(capability.result.title, /partly ready/i);
});

test("windows input control blocks unsupported pointer actions when only keyboard support exists", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const streamState = await startWindowsScreenStream({
    signalingService,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-input-2"
  });

  const inputState = applyWindowsInputEvent({
    checks: {
      screen: true,
      input: true
    },
    streamState,
    inputCapability: detectWindowsInputCapability({
      checks: {
        screen: true,
        input: true
      },
      platform: "win32",
      probeNativeInput: () => ({
        driver: "powershell",
        pointer: false,
        keyboard: true,
        scroll: false
      })
    }),
    applyNativeInput: () => {},
    event: {
      action: "pointer_move",
      x: 100,
      y: 40
    }
  });

  assert.equal(inputState.ok, false);
  assert.equal(inputState.state, "unsupported");
  assert.match(inputState.result.message, /pointer helper/i);
});

test("windows input control stays blocked when input permission is denied", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const streamState = await startWindowsScreenStream({
    signalingService,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "stream-input-3"
  });

  const inputState = checkWindowsInputControl({
    checks: {
      screen: true,
      input: false
    },
    streamState
  });

  assert.equal(inputState.ok, false);
  assert.equal(inputState.state, "blocked");
  assert.match(inputState.result.title, /needs permission/i);
});

test("windows file browsing allows paths inside safe roots", () => {
  const result = evaluateWindowsBrowsePath({
    rootPaths: ["C:/Users/agent/Documents", "C:/Users/agent/Desktop"],
    targetPath: "C:/Users/agent/Documents/project-notes",
    checks: {
      file_browser: true
    }
  });

  assert.equal(result.allowed, true);
  assert.match(result.result.title, /ready to browse/i);
});

test("windows file browsing blocks paths outside safe roots", () => {
  const result = evaluateWindowsBrowsePath({
    rootPaths: ["C:/Users/agent/Documents"],
    targetPath: "C:/Users/agent/Downloads",
    checks: {
      file_browser: true
    }
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "path_blocked");
  assert.match(result.result.title, /not available for browsing/i);
});

test("windows file browsing blocks traversal attempts", () => {
  const result = evaluateWindowsBrowsePath({
    rootPaths: ["C:/Users/agent/Documents"],
    targetPath: "C:/Users/agent/Documents/../Secrets",
    checks: {
      file_browser: true
    }
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "traversal_blocked");
  assert.match(result.result.message, /outside the allowed folders/i);
});

test("windows upload paths stay owner-scoped", () => {
  const target = createWindowsUploadTarget({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    relativePath: "captures/screen.png"
  });

  assert.equal(target.allowed, true);
  assert.equal(target.path, "accounts/acct-1/uploads/windows-host-1/captures/screen.png");
});

test("windows upload metadata persists through the owner-scoped writer", async () => {
  const writes = [];

  const persisted = await persistWindowsUploadMetadata({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    relativePath: "captures/screen.png",
    contentType: "image/png",
    sizeBytes: 2048,
    now: () => "2026-03-17T06:20:00.000Z",
    writeUpload: async (upload) => {
      writes.push(upload);
    }
  });

  assert.equal(persisted.ok, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].uploadKind, "upload");
  assert.equal(writes[0].path, "accounts/acct-1/uploads/windows-host-1/captures/screen.png");
});

test("windows upload paths block cross-account writes", () => {
  const target = createWindowsUploadTarget({
    authenticatedAccountId: "acct-2",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    relativePath: "captures/screen.png"
  });

  assert.equal(target.allowed, false);
  assert.match(target.result.title, /different account/i);
});

test("windows artifact paths block invalid relative paths", () => {
  const target = createWindowsArtifactPath({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    sessionId: "session-1",
    relativePath: "../secrets.txt"
  });

  assert.equal(target.allowed, false);
  assert.match(target.result.title, /not allowed/i);
});

test("windows artifact metadata persists and streaming shell keeps the file label safe", async () => {
  const writes = [];

  const persisted = await persistWindowsArtifactMetadata({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "windows-host-1",
    sessionId: "session-1",
    queueItemId: "queue-1",
    relativePath: "captures/after-fix.png",
    contentType: "image/png",
    sizeBytes: 4096,
    now: () => "2026-03-17T06:21:00.000Z",
    writeUpload: async (upload) => {
      writes.push(upload);
    }
  });
  const html = renderWindowsStreamingShell({
    device: {
      deviceId: "windows-host-1",
      label: "Back Office PC"
    },
    uploads: [persisted.upload]
  });

  assert.equal(persisted.ok, true);
  assert.equal(writes[0].uploadKind, "artifact");
  assert.match(html, /Latest saved file/);
  assert.match(html, /after-fix\.png/);
  assert.doesNotMatch(html, /accounts\/acct-1\/artifacts/i);
});

test("windows realtime transport runtime streams repeated frames through the signaling transport lane", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const started = await signalingService.start();
  const fakeWebRtc = createFakeWebRtcHarness();
  fakeWebRtc.setStats(new Map([
    ["candidate-pair", {
      id: "candidate-pair",
      type: "candidate-pair",
      nominated: true,
      currentRoundTripTime: 0.34,
      availableOutgoingBitrate: 460000
    }],
    ["outbound-rtp", {
      id: "outbound-rtp",
      type: "outbound-rtp",
      kind: "video",
      packetsSent: 140,
      packetsLost: 16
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
    const transportRuntime = createWindowsRealtimeTransportRuntime({
      transportOrigin: `http://127.0.0.1:${started.port}`,
      signalingService,
      authenticatedAccountId: "acct-1",
      accountId: "acct-1",
      deviceId: "windows-host-1",
      sessionId: "windows-transport-1",
      checks: {
        platform: "win32",
        screen: true,
        input: true
      },
      probeNativeCapture: () => ({
        available: true,
        driver: "test-capture",
        frameFormat: "image/png"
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
      sessionId: "windows-transport-1",
      role: "viewer",
      authenticatedAccountId: "acct-1"
    }));

    await waitForSocketMessage(viewer, "transport_ready");
    const offer = await waitForSocketMessage(viewer, "transport_signal");
    viewer.send(JSON.stringify(createTransportMessage({
      type: "transport_quality",
      body: {
        sessionId: "windows-transport-1",
        qualityMode: "low"
      }
    })));
    await waitForQualityMode(() => transportRuntime.getState().qualityMode, "low");
    await waitForAdaptiveTier(() => transportRuntime.getState().transportProfile?.adaptiveTier, "degraded");
    assert.equal(startedRuntime.transportState, "live");
    assert.equal(offer.body.signalType, "offer");
    assert.ok(captureCount >= 1);
    assert.equal(transportRuntime.getState().webrtcState, "connected");
    assert.equal(transportRuntime.getState().qualityMode, "low");
    assert.equal(transportRuntime.getState().transportProfile?.adaptiveTier, "degraded");
    assert.ok((transportRuntime.getState().transportProfile?.resolutionScale || 0) > 2);

    viewer.close();
    await transportRuntime.stop();
  } finally {
    await started.close();
  }
});

test("windows realtime transport runtime renegotiates after a failed peer while the viewer stays connected", async () => {
  const { signalingService } = createPersistedSignalingHarness();
  const started = await signalingService.start();
  const fakeWebRtc = createFakeWebRtcHarness();
  let captureCount = 0;

  try {
    const transportRuntime = createWindowsRealtimeTransportRuntime({
      transportOrigin: `http://127.0.0.1:${started.port}`,
      signalingService,
      authenticatedAccountId: "acct-1",
      accountId: "acct-1",
      deviceId: "windows-host-1",
      sessionId: "windows-transport-retry-1",
      checks: {
        platform: "win32",
        screen: true,
        input: true
      },
      probeNativeCapture: () => ({
        available: true,
        driver: "test-capture",
        frameFormat: "image/png"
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
      sessionId: "windows-transport-retry-1",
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
      "windows initial transport offer"
    );
    assert.equal(fakeWebRtc.connectionCount(), 1);

    fakeWebRtc.failLatestConnection();

    await waitForConnectionCount(() => fakeWebRtc.connectionCount(), 2);
    const nextOffer = await waitForRecordedSocketMessage(
      recordedMessages,
      (message) => message.type === "transport_signal"
        && (message.body?.signalSequence || 0) > (initialOffer.body?.signalSequence || 0),
      "windows renegotiated transport offer"
    );
    assert.equal(nextOffer.body.signalType, "offer");
    assert.equal(transportRuntime.getState().viewerCount, 1);

    viewer.close();
    await transportRuntime.stop();
  } finally {
    await started.close();
  }
});

test("windows desktop shell app exposes a thin product-shell manifest", () => {
  const shellApp = createWindowsDesktopShellApp({
    stage: "ready",
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    device: {
      deviceId: "windows-host-1",
      label: "Back Office PC",
      status: "online"
    },
    presence: {
      status: "online",
      device: {
        deviceId: "windows-host-1",
        label: "Back Office PC",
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

  assert.equal(shellApp.appId, "deskpilot.desktop.windows");
  assert.equal(shellApp.platform, "windows");
  assert.equal(shellApp.stage, "ready");
  assert.equal(shellApp.window.minWidth, 920);
  assert.equal(shellApp.tray.supported, true);
  assert.equal(shellApp.launch.closeBehavior, "hide_to_background");
  assert.match(shellApp.html, /deskpilot-windows-product-shell/);
  assert.match(shellApp.html, /A thin product shell around the existing Windows host runtime/);
});

test("windows desktop shell screens stay plain-English across setup states", () => {
  const welcome = renderWindowsDesktopWelcomeScreen();
  const auth = renderWindowsDesktopAuthFlow({
    auth: {
      email: "owner-at-example.com"
    }
  });
  const onboarding = renderWindowsDesktopOnboardingWizard({
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    auth: {
      state: "signed_in"
    },
    onboarding: {
      deviceName: "Back Office PC"
    },
    checks: {
      screen: false,
      input: false
    },
    background: {
      enabled: true
    },
    platform: "win32"
  });
  const permissions = renderWindowsDesktopPermissionGuide({
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    device: {
      deviceId: "windows-host-1",
      label: "Back Office PC",
      status: "online"
    },
    checks: {
      screen: true,
      input: true
    },
    platform: "win32"
  });
  const ready = renderWindowsDesktopReadyState({
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    presence: {
      status: "online",
      device: {
        deviceId: "windows-host-1",
        label: "Back Office PC",
        status: "online"
      }
    },
    streamState: {
      state: "active"
    },
    checks: {
      screen: true,
      input: true
    },
    platform: "win32"
  });
  const background = renderWindowsDesktopBackgroundMode({
    background: {
      enabled: true,
      startHidden: true
    }
  });
  const backgroundShell = renderWindowsDesktopShellApp({
    stage: "background",
    account: {
      accountId: "acct-1",
      label: "Support desk"
    },
    device: {
      deviceId: "windows-host-1",
      label: "Back Office PC",
      status: "online"
    },
    background: {
      enabled: true,
      previewOnly: true
    }
  });

  assert.match(welcome, /Set up this PC once, then let DeskPilot keep it ready/);
  assert.match(auth, /Add a valid DeskPilot account email/);
  assert.match(onboarding, /A short setup path gets this PC ready/);
  assert.match(permissions, /Review readiness for Back Office PC/);
  assert.match(permissions, /Full access is on by default for the signed-in owner/);
  assert.match(ready, /DeskPilot is nearly ready|DeskPilot is ready on this PC/);
  assert.match(ready, /Host status: online and ready/);
  assert.match(background, /system tray/i);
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
      frameId: `windows-frame-${sequence}`,
      capturedAt: `2026-03-18T08:10:0${sequence}.000Z`,
      localPath: `C:/Temp/windows-frame-${sequence}.png`,
      contentType: "image/png",
      sizeBytes: 48 + sequence,
      width: 1366,
      height: 768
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

async function waitForQualityMode(readQualityMode, expectedQualityMode) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (readQualityMode() === expectedQualityMode) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for windows quality mode ${expectedQualityMode}.`);
}

async function waitForAdaptiveTier(readAdaptiveTier, expectedAdaptiveTier) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (readAdaptiveTier() === expectedAdaptiveTier) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for windows adaptive tier ${expectedAdaptiveTier}.`);
}

async function waitForConnectionCount(readCount, expectedCount) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (readCount() >= expectedCount) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(`Timed out waiting for windows transport peer count ${expectedCount}.`);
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
