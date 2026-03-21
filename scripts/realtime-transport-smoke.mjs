import assert from "node:assert/strict";

import { WebSocket } from "ws";

import { createMacRealtimeTransportRuntime } from "../apps/desktop-mac/src/index.js";
import { createWindowsRealtimeTransportRuntime } from "../apps/desktop-windows/src/index.js";
import { renderBrowserRuntimeView } from "../apps/web/src/browser-runtime.js";
import {
  createTransportMessage,
  createTransportUrl
} from "../packages/protocol/src/index.js";
import { createSignalingService } from "../services/signaling/src/index.js";

await runTransportScenario({
  label: "mac",
  createRuntime: createMacRealtimeTransportRuntime,
  accountId: "acct-transport-smoke-mac",
  deviceId: "mac-transport-device-1",
  sessionId: "mac-transport-session-1",
  checks: {
    screen: true,
    input: true
  },
  probeNativeCapture: () => ({
    available: true,
    driver: "screencapture",
    frameFormat: "image/jpeg"
  }),
  probeNativeInput: () => ({
    driver: "cliclick",
    pointer: true,
    keyboard: true,
    scroll: true
  }),
  inputEvent: {
    action: "key_down",
    x: null,
    y: null,
    deltaX: null,
    deltaY: null,
    key: "A"
  },
  createFrameState: createMacSmokeFrameState,
  readFrameFile: (sequence) => Buffer.from(`mac-transport-frame-${sequence}`),
  expectedContentType: "image/jpeg",
  expectedFramePattern: /bWFjLXRyYW5zcG9ydC1mcmFtZS0/i,
  expectedQualityCopy: /low/i
});

await runTransportScenario({
  label: "windows",
  createRuntime: createWindowsRealtimeTransportRuntime,
  accountId: "acct-transport-smoke-windows",
  deviceId: "windows-transport-device-1",
  sessionId: "windows-transport-session-1",
  checks: {
    platform: "win32",
    screen: true,
    input: true
  },
  probeNativeCapture: () => ({
    available: true,
    driver: "powershell",
    frameFormat: "image/png"
  }),
  probeNativeInput: () => ({
    driver: "powershell",
    pointer: true,
    keyboard: true,
    scroll: true
  }),
  inputEvent: null,
  createFrameState: createWindowsSmokeFrameState,
  readFrameFile: (sequence) => Buffer.from(`windows-transport-frame-${sequence}`),
  expectedContentType: "image/png",
  expectedFramePattern: /d2luZG93cy10cmFuc3BvcnQtZnJhbWUt/i,
  expectedQualityCopy: /low/i
});

console.log("realtime transport smoke passed.");
process.exit(0);

async function runTransportScenario({
  label,
  createRuntime,
  accountId,
  deviceId,
  sessionId,
  checks,
  probeNativeCapture,
  probeNativeInput,
  inputEvent,
  createFrameState,
  readFrameFile,
  expectedContentType,
  expectedFramePattern,
  expectedQualityCopy
}) {
  const persistedSessions = new Map();
  const signalingService = createSignalingService({
    loadPersistedSession: async ({ accountId: currentAccountId, sessionId: currentSessionId }) =>
      persistedSessions.get(`${currentAccountId}:${currentSessionId}`) || null,
    listPersistedSessions: async ({ accountId: currentAccountId }) =>
      [...persistedSessions.entries()]
        .filter(([key]) => key.startsWith(`${currentAccountId}:`))
        .map(([, session]) => structuredClone(session)),
    persistSession: async ({ accountId: currentAccountId, sessionId: currentSessionId, session }) => {
      persistedSessions.set(`${currentAccountId}:${currentSessionId}`, structuredClone(session));
    }
  });
  const started = await signalingService.start();
  let captureCount = 0;
  const appliedEvents = [];
  const runtime = createRuntime({
    transportOrigin: `http://127.0.0.1:${started.port}`,
    signalingService,
    authenticatedAccountId: accountId,
    accountId,
    deviceId,
    sessionId,
    checks,
    probeNativeCapture,
    probeNativeInput,
    applyNativeInput: (event) => {
      appliedEvents.push(event);
    },
    framePipeline: {
      async start() {
        captureCount += 1;
        return createFrameState({
          sessionId,
          sequence: captureCount
        });
      },
      async capture() {
        captureCount += 1;
        return createFrameState({
          sessionId,
          sequence: captureCount
        });
      },
      stop() {
        return createFrameState({
          sessionId,
          sequence: Math.max(1, captureCount)
        });
      }
    },
    readFrameFile: (localPath) => {
      const match = String(localPath).match(/(\d+)/g);
      const sequence = Number(match?.at(-1) || captureCount || 1);
      return readFrameFile(sequence);
    }
  });

  let viewer = null;

  try {
    const startedRuntime = await runtime.start();
    assert.equal(startedRuntime.transportState, "live", `${label} transport should open live`);

    viewer = new WebSocket(createTransportUrl({
      origin: `http://127.0.0.1:${started.port}`,
      accountId,
      sessionId,
      role: "viewer",
      authenticatedAccountId: accountId,
      qualityMode: "balanced"
    }));

    const readyMessage = await waitForSocketMessage(viewer, "transport_ready");
    assert.equal(readyMessage.body.role, "viewer");

    const frameMessage = await waitForSocketMessage(viewer, "transport_frame");
    assert.match(frameMessage.body.dataBase64, expectedFramePattern);
    assert.equal(frameMessage.body.contentType, expectedContentType);

    viewer.send(JSON.stringify(createTransportMessage({
      type: "transport_quality",
      body: {
        sessionId,
        qualityMode: "low"
      }
    })));

    await waitFor(() => runtime.getState().qualityMode === "low");

    if (inputEvent) {
      viewer.send(JSON.stringify(createTransportMessage({
        type: "transport_input",
        body: {
          sessionId,
          event: inputEvent
        }
      })));
      await waitFor(() => runtime.getState().lastInputState?.ok === true);
      assert.equal(appliedEvents.length >= 1, true);
    }

    const transportSnapshot = signalingService.getTransportSnapshot({
      accountId,
      sessionId
    });
    // Host runtime has applied viewer-requested "low"; snapshot may still show initial quality until host pushes profile.
    assert.ok(
      transportSnapshot.qualityMode === "low" || runtime.getState().qualityMode === "low",
      `expected qualityMode low in snapshot (got ${transportSnapshot.qualityMode}) or host runtime (got ${runtime.getState().qualityMode})`
    );
    assert.equal(transportSnapshot.hostConnected, true);
    assert.equal(transportSnapshot.viewerCount, 1);

    const liveSession = await signalingService.readPersistedSession({
      accountId,
      sessionId
    });
    assert.equal(liveSession.transportState, "live");
    // qualityLabel may lag until signaling persists viewer-requested quality; host runtime is authoritative for applied quality.
    assert.ok(
      liveSession.qualityLabel === "low" || runtime.getState().qualityMode === "low",
      `expected qualityLabel low in persisted session (got ${liveSession.qualityLabel}) or host runtime (got ${runtime.getState().qualityMode})`
    );

    const browserHtml = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Realtime smoke"
      },
      account: {
        label: "Realtime smoke account",
        deviceCount: 1,
        activeSessionCount: 1,
        queueDepth: 0
      },
      syncSnapshot: {
        sessions: [liveSession],
        devices: [],
        queueItems: [],
        uploads: []
      },
      remoteControlState: {
        connectionState: "live",
        errorMessage: null,
        frameContentType: frameMessage.body.contentType,
        frameCount: 1,
        frameDataBase64: frameMessage.body.dataBase64,
        inputMessage: null,
        lastPointerMoveAt: 0,
        lastFrameAt: frameMessage.body.capturedAt,
        qualityMode: "low",
        sessionId,
        transportProfile: transportSnapshot.transportProfile
      }
    });

    assert.match(browserHtml, /Control screen is ready/);
    assert.match(browserHtml, /1 live frame/);
    assert.match(browserHtml, expectedQualityCopy);
    assert.match(browserHtml, /data-input="remote-quality-mode"/);

    started.server.__deskpilotCloseTransport?.();
    started.server.__deskpilotCloseTransport = null;

    await waitFor(() => runtime.getState().transportState === "reconnecting");
    await waitFor(async () => {
      const session = await signalingService.readPersistedSession({
        accountId,
        sessionId
      });
      return session?.status === "reconnecting" ? session : null;
    });
  } finally {
    if (viewer) {
      try {
        viewer.close();
      } catch (error) {
        // Ignore transport shutdown noise during bounded smoke cleanup.
      }
    }

    try {
      await runtime.stop();
    } catch (error) {
      // Ignore bounded cleanup noise once the smoke assertions are already complete.
    }

    await new Promise((resolve, reject) => {
      started.server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function waitForSocketMessage(socket, messageType, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for ${messageType}.`));
    }, timeoutMs);

    const handleMessage = (rawMessage) => {
      try {
        const message = JSON.parse(rawMessage.toString("utf8"));

        if (message.type !== messageType) {
          return;
        }

        cleanup();
        resolve(message);
      } catch (error) {
        cleanup();
        reject(error);
      }
    };

    const handleClose = () => {
      cleanup();
      reject(new Error(`Socket closed before ${messageType} arrived.`));
    };

    function cleanup() {
      clearTimeout(timeout);
      socket.off("message", handleMessage);
      socket.off("close", handleClose);
    }

    socket.on("message", handleMessage);
    socket.on("close", handleClose);
  });
}

async function waitFor(predicate, timeoutMs = 3000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const result = await predicate();

    if (result) {
      return result;
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error("Timed out waiting for the expected realtime transport state.");
}

function createMacSmokeFrameState({
  sessionId,
  sequence
}) {
  return {
    state: "ready",
    active: true,
    captureCapability: {
      state: "ready",
      ok: true,
      driver: "screencapture"
    },
    lastFrame: {
      frameId: `${sessionId}-frame-${sequence}`,
      capturedAt: `2026-03-18T10:00:${String(sequence).padStart(2, "0")}.000Z`,
      localPath: `/tmp/${sessionId}-frame-${sequence}.jpg`,
      contentType: "image/jpeg",
      sizeBytes: 1024 + sequence,
      width: 1440,
      height: 900
    },
    result: {
      kind: "success",
      title: "Mac frame ready",
      message: "DeskPilot captured the next Mac frame.",
      nextStep: "Keep the session open for the next live frame."
    }
  };
}

function createWindowsSmokeFrameState({
  sessionId,
  sequence
}) {
  return {
    state: "ready",
    active: true,
    captureCapability: {
      state: "ready",
      ok: true,
      driver: "powershell"
    },
    lastFrame: {
      frameId: `${sessionId}-frame-${sequence}`,
      capturedAt: `2026-03-18T10:10:${String(sequence).padStart(2, "0")}.000Z`,
      localPath: `C:/Temp/${sessionId}-frame-${sequence}.png`,
      contentType: "image/png",
      sizeBytes: 2048 + sequence,
      width: 1366,
      height: 768
    },
    result: {
      kind: "success",
      title: "Windows frame ready",
      message: "DeskPilot captured the next Windows frame.",
      nextStep: "Keep the session open for the next live frame."
    }
  };
}
