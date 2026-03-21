import assert from "node:assert/strict";

import jpeg from "jpeg-js";
import wrtc from "@roamhq/wrtc";
import pngPackage from "pngjs";
import { WebSocket } from "ws";

import { createMacRealtimeTransportRuntime } from "../apps/desktop-mac/src/index.js";
import { createWindowsRealtimeTransportRuntime } from "../apps/desktop-windows/src/index.js";
import { createTransportMessage, createTransportUrl, parseTransportMessage } from "../packages/protocol/src/index.js";
import { createSignalingService } from "../services/signaling/src/index.js";

const { PNG } = pngPackage;
const { RTCPeerConnection } = wrtc;
const { RTCVideoSink } = wrtc.nonstandard;

await runWebRtcScenario({
  label: "mac",
  createRuntime: createMacRealtimeTransportRuntime,
  accountId: "acct-webrtc-mac",
  deviceId: "mac-webrtc-device-1",
  sessionId: "mac-webrtc-session-1",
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
  createFrameState: createMacSmokeFrameState,
  readFrameFile: (sequence) => createJpegFrameBuffer(sequence),
  inputEvent: {
    action: "key_down",
    x: null,
    y: null,
    deltaX: null,
    deltaY: null,
    key: "A"
  }
});

await runWebRtcScenario({
  label: "windows",
  createRuntime: createWindowsRealtimeTransportRuntime,
  accountId: "acct-webrtc-windows",
  deviceId: "windows-webrtc-device-1",
  sessionId: "windows-webrtc-session-1",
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
  createFrameState: createWindowsSmokeFrameState,
  readFrameFile: (sequence) => createPngFrameBuffer(sequence),
  inputEvent: {
    action: "pointer_move",
    x: 90,
    y: 60,
    deltaX: null,
    deltaY: null,
    key: null
  }
});

console.log("webrtc media smoke passed.");
process.exit(0);

async function runWebRtcScenario({
  label,
  createRuntime,
  accountId,
  deviceId,
  sessionId,
  checks,
  probeNativeCapture,
  probeNativeInput,
  createFrameState,
  readFrameFile,
  inputEvent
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
  const firstVideoFrame = createDeferred();
  const controlChannelReady = createDeferred();
  let viewerSocket = null;
  let viewerPeer = null;
  let viewerVideoSink = null;
  let viewerControlChannel = null;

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

  try {
    const startedRuntime = await runtime.start();
    assert.equal(startedRuntime.transportState, "live", `${label} transport should open live`);

    viewerPeer = new RTCPeerConnection({
      iceServers: []
    });
    viewerPeer.onicecandidate = ({ candidate }) => {
      if (!candidate || !viewerSocket || viewerSocket.readyState !== WebSocket.OPEN) {
        return;
      }

      viewerSocket.send(JSON.stringify(createTransportMessage({
        type: "transport_signal",
        body: {
          sessionId,
          signalType: "ice_candidate",
          candidate: candidate.toJSON ? candidate.toJSON() : candidate
        }
      })));
    };
    viewerPeer.ondatachannel = ({ channel }) => {
      viewerControlChannel = channel;
      channel.onopen = () => {
        controlChannelReady.resolve(channel);
      };
    };
    viewerPeer.ontrack = ({ track }) => {
      viewerVideoSink = new RTCVideoSink(track);
      viewerVideoSink.onframe = (frameEvent) => {
        firstVideoFrame.resolve(frameEvent?.frame || frameEvent);
      };
    };

    viewerSocket = new WebSocket(createTransportUrl({
      origin: `http://127.0.0.1:${started.port}`,
      accountId,
      sessionId,
      role: "viewer",
      authenticatedAccountId: accountId,
      qualityMode: "balanced",
      requestedTransport: "webrtc"
    }));
    viewerSocket.on("message", (rawMessage) => {
      const message = parseTransportMessage(rawMessage.toString("utf8"));

      if (message.type === "transport_signal") {
        void handleViewerSignal({
          viewerPeer,
          viewerSocket,
          sessionId,
          body: message.body
        });
      }
    });

    const readyMessage = await waitForSocketMessage(viewerSocket, "transport_ready");
    assert.equal(readyMessage.body.role, "viewer");
    assert.equal(readyMessage.body.requestedTransport, "webrtc");

    const videoFrame = await waitForDeferred(firstVideoFrame, `${label} WebRTC video frame`);
    assert.equal(videoFrame.width > 0, true);
    assert.equal(videoFrame.height > 0, true);

    const controlChannel = await waitForDeferred(controlChannelReady, `${label} WebRTC control channel`);
    controlChannel.send(JSON.stringify(createTransportMessage({
      type: "transport_quality",
      body: {
        sessionId,
        qualityMode: "low"
      }
    })));
    await waitFor(() => runtime.getState().qualityMode === "low");

    controlChannel.send(JSON.stringify(createTransportMessage({
      type: "transport_input",
      body: {
        sessionId,
        event: inputEvent
      }
    })));
    await waitFor(() => runtime.getState().lastInputState?.ok === true);
    assert.equal(appliedEvents.length >= 1, true);

    await waitFor(async () => {
      const session = await signalingService.readPersistedSession({
        accountId,
        sessionId
      });
      return session?.transportProtocol === "webrtc" ? session : null;
    });

    const transportSnapshot = await waitFor(() => {
      const snapshot = signalingService.getTransportSnapshot({
        accountId,
        sessionId
      });

      return snapshot?.qualityMode === "low" ? snapshot : null;
    });
    assert.equal(transportSnapshot.activeTransport, "webrtc");
    assert.equal(transportSnapshot.requestedTransport, "webrtc");
    assert.equal(transportSnapshot.qualityMode, "low");
  } finally {
    if (viewerVideoSink) {
      try {
        viewerVideoSink.stop();
      } catch {}
    }

    if (viewerControlChannel) {
      try {
        viewerControlChannel.close();
      } catch {}
    }

    if (viewerPeer) {
      try {
        viewerPeer.close();
      } catch {}
    }

    if (viewerSocket) {
      try {
        viewerSocket.close();
      } catch {}
    }

    try {
      await runtime.stop();
    } catch {}

    await new Promise((resolve, reject) => {
      started.server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function handleViewerSignal({
  viewerPeer,
  viewerSocket,
  sessionId,
  body = {}
}) {
  if (body.signalType === "offer" && body.description) {
    await viewerPeer.setRemoteDescription(body.description);
    const answer = await viewerPeer.createAnswer();
    await viewerPeer.setLocalDescription(answer);
    viewerSocket.send(JSON.stringify(createTransportMessage({
      type: "transport_signal",
      body: {
        sessionId,
        signalType: "answer",
        description: {
          type: answer.type,
          sdp: answer.sdp
        }
      }
    })));
    return;
  }

  if (body.signalType === "ice_candidate" && body.candidate) {
    try {
      await viewerPeer.addIceCandidate(body.candidate);
    } catch {}
  }
}

function createDeferred() {
  let resolved = false;
  let rejected = false;
  let resolvePromise = () => {};
  let rejectPromise = () => {};
  const promise = new Promise((resolve, reject) => {
    resolvePromise = (value) => {
      if (resolved || rejected) {
        return;
      }
      resolved = true;
      resolve(value);
    };
    rejectPromise = (error) => {
      if (resolved || rejected) {
        return;
      }
      rejected = true;
      reject(error);
    };
  });

  return {
    promise,
    resolve: resolvePromise,
    reject: rejectPromise
  };
}

async function waitForDeferred(deferred, label, timeoutMs = 5000) {
  const timeout = setTimeout(() => {
    deferred.reject(new Error(`Timed out waiting for ${label}.`));
  }, timeoutMs);

  try {
    return await deferred.promise;
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForSocketMessage(socket, messageType, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for ${messageType}.`));
    }, timeoutMs);

    const handleMessage = (rawMessage) => {
      try {
        const message = parseTransportMessage(rawMessage.toString("utf8"));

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

async function waitFor(predicate, timeoutMs = 5000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const result = await predicate();

    if (result) {
      return result;
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error("Timed out waiting for the expected WebRTC transport state.");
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
      capturedAt: `2026-03-18T12:00:${String(sequence).padStart(2, "0")}.000Z`,
      localPath: `/tmp/${sessionId}-frame-${sequence}.jpg`,
      contentType: "image/jpeg",
      sizeBytes: 4096 + sequence,
      width: 640,
      height: 360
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
      capturedAt: `2026-03-18T12:10:${String(sequence).padStart(2, "0")}.000Z`,
      localPath: `C:/Temp/${sessionId}-frame-${sequence}.png`,
      contentType: "image/png",
      sizeBytes: 4096 + sequence,
      width: 640,
      height: 360
    },
    result: {
      kind: "success",
      title: "Windows frame ready",
      message: "DeskPilot captured the next Windows frame.",
      nextStep: "Keep the session open for the next live frame."
    }
  };
}

function createJpegFrameBuffer(sequence) {
  const frame = createRgbaFrame(sequence);

  return Buffer.from(jpeg.encode(frame, 72).data);
}

function createPngFrameBuffer(sequence) {
  const frame = createRgbaFrame(sequence);
  const png = new PNG({
    width: frame.width,
    height: frame.height
  });
  png.data = Buffer.from(frame.data);
  return PNG.sync.write(png);
}

function createRgbaFrame(sequence) {
  const width = 640;
  const height = 360;
  const data = Buffer.alloc(width * height * 4);

  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = (sequence * 40) % 255;
    data[offset + 1] = (80 + sequence * 20) % 255;
    data[offset + 2] = (140 + sequence * 15) % 255;
    data[offset + 3] = 255;
  }

  return {
    width,
    height,
    data
  };
}
