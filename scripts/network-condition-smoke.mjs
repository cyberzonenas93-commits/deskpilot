import assert from "node:assert/strict";

import pngPackage from "pngjs";
import { WebSocket } from "ws";

import { createMacRealtimeTransportRuntime } from "../apps/desktop-mac/src/index.js";
import {
  measureFrameDelayMs,
  measureSocketRttMs
} from "../apps/web/src/browser-app.js";
import {
  createTransportMessage,
  createTransportUrl,
  parseTransportMessage,
  resolveTransportProfile
} from "../packages/protocol/src/index.js";
import { createSignalingService } from "../services/signaling/src/index.js";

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

const accountId = "acct-connectivity-smoke";
const deviceId = "mac-connectivity-device-1";
const sessionId = "mac-connectivity-session-1";
const iceServers = [
  {
    urls: [
      "stun:stun.deskpilot.example:3478"
    ]
  },
  {
    urls: [
      "turn:turn.deskpilot.example:3478?transport=udp"
    ],
    username: "deskpilot-user",
    credential: "deskpilot-secret"
  }
];

await runConnectivityScenario();

console.log("network condition smoke passed.");
process.exit(0);

async function runConnectivityScenario() {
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
  const fakeWebRtc = createFakeWebRtcHarness();
  let frameSequence = 0;
  let viewerSocket = null;
  let viewerMessages = null;

  const runtime = createMacRealtimeTransportRuntime({
    transportOrigin: `http://127.0.0.1:${started.port}`,
    signalingService,
    authenticatedAccountId: accountId,
    accountId,
    deviceId,
    sessionId,
    checks: {
      screen: true,
      input: true
    },
    probeNativeCapture: () => ({
      available: true,
      driver: "screencapture",
      frameFormat: "image/png"
    }),
    probeNativeInput: () => ({
      driver: "cliclick",
      pointer: true,
      keyboard: true,
      scroll: true
    }),
    applyNativeInput: () => {},
    framePipeline: {
      async start() {
        frameSequence += 1;
        return createFrameState({
          sessionId,
          sequence: frameSequence
        });
      },
      async capture() {
        frameSequence += 1;
        return createFrameState({
          sessionId,
          sequence: frameSequence
        });
      },
      stop() {
        return createFrameState({
          sessionId,
          sequence: Math.max(1, frameSequence)
        });
      }
    },
    readFrameFile: () => TINY_PNG_BUFFER,
    createPeerConnection: (configuration) => fakeWebRtc.createPeerConnection(configuration),
    createSessionDescription: (description) => description,
    createIceCandidate: (candidate) => candidate,
    createVideoSource: () => fakeWebRtc.createVideoSource(),
    iceServers,
    metricsIntervalMs: 40
  });

  try {
    const startedRuntime = await runtime.start();
    assert.equal(startedRuntime.transportState, "live");

    viewerSocket = new WebSocket(createTransportUrl({
      origin: `http://127.0.0.1:${started.port}`,
      accountId,
      sessionId,
      role: "viewer",
      authenticatedAccountId: accountId,
      qualityMode: "balanced",
      requestedTransport: "webrtc"
    }));
    viewerMessages = createSocketMessageRecorder(viewerSocket);

    const readyMessage = await viewerMessages.waitFor("transport_ready");
    assert.equal(readyMessage.body.role, "viewer");
    assert.equal(readyMessage.body.requestedTransport, "webrtc");

    const firstOffer = await viewerMessages.waitFor("transport_signal", (message) =>
      message.body?.signalType === "offer"
    );
    assert.equal(Number.isInteger(firstOffer.body.signalSequence) && firstOffer.body.signalSequence >= 1, true);
    assert.equal(firstOffer.body.sourceRole, "host");

    const firstPeer = await waitFor(
      () => fakeWebRtc.getLatestConnection(),
      5000,
      "the first host peer connection"
    );
    assert.deepEqual(firstPeer.configuration.iceServers, iceServers);

    const relayedIceCandidate = await viewerMessages.waitFor("transport_signal", (message) =>
      message.body?.signalType === "ice_candidate"
    );
    assert.equal(relayedIceCandidate.body.sourceRole, "host");
    assert.equal(Number.isInteger(relayedIceCandidate.body.signalSequence) && relayedIceCandidate.body.signalSequence >= 1, true);
    assert.equal(typeof relayedIceCandidate.body.sentAt, "string");

    viewerSocket.send(JSON.stringify(createTransportMessage({
      type: "transport_signal",
      body: {
        sessionId,
        signalType: "ice_candidate",
        candidate: {
          candidate: "candidate:1 1 udp 2130706431 192.0.2.10 54545 typ host",
          sdpMid: "0",
          sdpMLineIndex: 0
        }
      }
    })));
    await waitFor(
      () => firstPeer.pendingIceCandidateCount() === 0,
      5000,
      "the host to flush queued ICE candidates"
    );

    viewerSocket.send(JSON.stringify(createTransportMessage({
      type: "transport_signal",
      body: {
        sessionId,
        signalType: "answer",
        description: {
          type: "answer",
          sdp: "fake-answer-sdp"
        }
      }
    })));

    await waitFor(() => runtime.getState().activeTransport === "webrtc", 5000, "the first WebRTC transport activation");
    await waitFor(() => firstPeer.remoteDescription?.type === "answer", 5000, "the first remote answer");
    await waitFor(() => firstPeer.addedIceCandidates.length === 1, 5000, "the first ICE candidate application");

    const inputSentAtMs = Date.now() - 45;
    viewerSocket.send(JSON.stringify(createTransportMessage({
      type: "transport_input",
      body: {
        sessionId,
        event: {
          action: "pointer_move",
          x: 82,
          y: 44,
          deltaX: null,
          deltaY: null,
          key: null,
          sentAtMs: inputSentAtMs
        }
      }
    })));
    await waitFor(() => runtime.getState().lastInputState?.ok === true, 5000, "the first input acknowledgement");

    const pingSentAtMs = Date.now() - 30;
    viewerSocket.send(JSON.stringify(createTransportMessage({
      type: "transport_ping",
      body: {
        sessionId,
        sentAtMs: pingSentAtMs
      }
    })));
    const pongMessage = await viewerMessages.waitFor("transport_pong", (message) =>
      message.body?.sentAtMs === pingSentAtMs
    );
    assert.equal(pongMessage.body.sentAtMs, pingSentAtMs);
    assert.equal(Number.isFinite(measureSocketRttMs(pongMessage.body.sentAtMs)), true);

    fakeWebRtc.setStats(createConstrainedStatsReport());
    const degradedSnapshot = await waitFor(() => {
      const snapshot = signalingService.getTransportSnapshot({
        accountId,
        sessionId
      });

      return snapshot?.transportProfile?.adaptiveTier === "degraded" ? snapshot : null;
    }, 4000, "the degraded transport snapshot");
    assert.equal(degradedSnapshot.transportProfile.qualityMode, "balanced");
    assert.equal(degradedSnapshot.transportProfile.adaptiveTier, "degraded");
    assert.equal(degradedSnapshot.transportMetrics.rttMs >= 300, true);
    assert.equal(degradedSnapshot.transportMetrics.inputDelayMs >= 0, true);
    assert.equal(
      degradedSnapshot.transportProfile.resolutionScale > resolveTransportProfile("balanced").resolutionScale,
      true
    );
    assert.equal(
      firstPeer.lastSenderParameters?.encodings?.[0]?.scaleResolutionDownBy > resolveTransportProfile("balanced").resolutionScale,
      true
    );

    fakeWebRtc.failLatestConnection();
    const fallbackFrame = await viewerMessages.waitFor("transport_frame");
    assert.equal(Number.isFinite(measureFrameDelayMs(fallbackFrame.body.capturedAt)), true);

    const fallbackSnapshot = await waitFor(() => {
      const snapshot = signalingService.getTransportSnapshot({
        accountId,
        sessionId
      });

      return snapshot?.activeTransport === "websocket" ? snapshot : null;
    }, 4000, "the websocket fallback snapshot");
    assert.equal(fallbackSnapshot.activeTransport, "websocket");

    const reconnectPromise = runtime.reconnect();
    await waitForOptionalSocketMessage(
      viewerMessages,
      "transport_status",
      (message) => message.body?.hostConnected === false,
      1000
    );
    await reconnectPromise;

    const secondPeer = await waitFor(() => {
      const latestConnection = fakeWebRtc.getLatestConnection();
      return latestConnection && latestConnection !== firstPeer ? latestConnection : null;
    }, 5000, "the replacement host peer connection");
    const secondOffer = await viewerMessages.waitFor("transport_signal", (message) =>
      message.body?.signalType === "offer"
    );
    assert.equal(secondOffer.body.sourceRole, "host");
    assert.equal(secondPeer !== firstPeer, true);

    viewerSocket.send(JSON.stringify(createTransportMessage({
      type: "transport_signal",
      body: {
        sessionId,
        signalType: "answer",
        description: {
          type: "answer",
          sdp: "fake-answer-sdp-reconnect"
        }
      }
    })));
    await waitFor(() => runtime.getState().activeTransport === "webrtc", 5000, "the reconnected WebRTC transport activation");

    const reconnectedSnapshot = await waitFor(() => {
      const snapshot = signalingService.getTransportSnapshot({
        accountId,
        sessionId
      });

      return snapshot?.activeTransport === "webrtc" && snapshot.hostConnected === true ? snapshot : null;
    }, 4000, "the reconnected transport snapshot");
    assert.equal(reconnectedSnapshot.viewerCount, 1);

    const persistedSession = await signalingService.readPersistedSession({
      accountId,
      sessionId
    });
    assert.equal(persistedSession.transportProtocol, "webrtc");
    assert.equal(persistedSession.transportProfile.adaptiveTier, "degraded");
  } finally {
    viewerMessages?.dispose();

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

function createFakeWebRtcHarness() {
  let statsReport = new Map();
  const connections = [];

  return {
    createPeerConnection(configuration = {}) {
      const senderState = {
        parameters: {
          encodings: [
            {}
          ]
        }
      };
      const controlChannel = {
        readyState: "connecting",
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
        configuration,
        connectionState: "new",
        localDescription: {
          type: "offer",
          sdp: `fake-offer-${connections.length + 1}`
        },
        remoteDescription: null,
        addedIceCandidates: [],
        lastSenderParameters: senderState.parameters,
        addTrack() {
          return {
            getParameters() {
              return structuredClone(senderState.parameters);
            },
            async setParameters(nextParameters) {
              senderState.parameters = structuredClone(nextParameters);
              peerConnection.lastSenderParameters = structuredClone(nextParameters);
            }
          };
        },
        createDataChannel() {
          return controlChannel;
        },
        async createOffer() {
          return this.localDescription;
        },
        async setLocalDescription(description) {
          this.localDescription = description;

          queueMicrotask(() => {
            this.onicecandidate?.({
              candidate: {
                toJSON() {
                  return {
                    candidate: `candidate:${connections.length} 1 udp 2122260223 192.0.2.${connections.length + 20} 5000 typ host`,
                    sdpMid: "0",
                    sdpMLineIndex: 0
                  };
                }
              }
            });
          });
        },
        async setRemoteDescription(description) {
          this.remoteDescription = description;
          controlChannel.readyState = "open";
          controlChannel.onopen?.();
          this.connectionState = "connected";
          this.onconnectionstatechange?.();
        },
        async addIceCandidate(candidate) {
          this.addedIceCandidates.push(candidate);
        },
        pendingIceCandidateCount() {
          return this.addedIceCandidates.length;
        },
        async getStats() {
          return statsReport;
        },
        fail() {
          controlChannel.readyState = "closed";
          controlChannel.onclose?.();
          this.connectionState = "failed";
          this.onconnectionstatechange?.();
        },
        close() {
          controlChannel.readyState = "closed";
          controlChannel.onclose?.();
          this.connectionState = "closed";
          this.onconnectionstatechange?.();
        },
        onicecandidate: null,
        onconnectionstatechange: null
      };

      connections.push(peerConnection);
      return peerConnection;
    },
    createVideoSource() {
      return {
        createTrack() {
          return {
            stop() {}
          };
        },
        onFrame() {}
      };
    },
    setStats(nextStats) {
      statsReport = nextStats;
    },
    getLatestConnection() {
      return connections.at(-1) || null;
    },
    failLatestConnection() {
      connections.at(-1)?.fail();
    }
  };
}

function createConstrainedStatsReport() {
  return new Map([
    [
      "candidate-pair-1",
      {
        id: "candidate-pair-1",
        type: "candidate-pair",
        nominated: true,
        state: "succeeded",
        currentRoundTripTime: 0.34,
        availableOutgoingBitrate: 260_000
      }
    ],
    [
      "outbound-video-1",
      {
        id: "outbound-video-1",
        type: "outbound-rtp",
        kind: "video",
        packetsSent: 80,
        packetsLost: 12
      }
    ]
  ]);
}

function createFrameState({
  sessionId: currentSessionId,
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
      frameId: `${currentSessionId}-frame-${sequence}`,
      capturedAt: new Date(Date.now() - 120).toISOString(),
      localPath: `/tmp/${currentSessionId}-frame-${sequence}.png`,
      contentType: "image/png",
      sizeBytes: TINY_PNG_BUFFER.byteLength,
      width: 2,
      height: 2
    },
    result: {
      kind: "success",
      title: "Frame ready",
      message: "DeskPilot captured the next frame.",
      nextStep: "Keep the session open for the next live frame."
    }
  };
}

function createSocketMessageRecorder(socket) {
  const messages = [];
  const handleMessage = (rawMessage) => {
    try {
      const parsed = parseTransportMessage(rawMessage.toString("utf8"));
      messages.push(parsed);
    } catch {}
  };

  socket.on("message", handleMessage);

  return {
    dispose() {
      socket.off("message", handleMessage);
    },
    async waitFor(type, predicate = () => true, timeoutMs = 5000) {
      const startedAt = Date.now();

      while (Date.now() - startedAt < timeoutMs) {
        const matchIndex = messages.findIndex((message) => message.type === type && predicate(message));

        if (matchIndex >= 0) {
          const [message] = messages.splice(matchIndex, 1);
          return message;
        }

        if (socket.readyState === WebSocket.CLOSED) {
          throw new Error(`Socket closed before ${type} arrived.`);
        }

        await wait(20);
      }

      throw new Error(`Timed out waiting for ${type}.`);
    }
  };
}

async function waitForOptionalSocketMessage(recorder, type, predicate = () => true, timeoutMs = 1000) {
  try {
    return await recorder.waitFor(type, predicate, timeoutMs);
  } catch {
    return null;
  }
}

async function waitFor(predicate, timeoutMs = 5000, label = "the expected network-condition state") {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const result = await predicate();

    if (result) {
      return result;
    }

    await wait(20);
  }

  throw new Error(`Timed out waiting for ${label}.`);
}

function wait(durationMs) {
  return new Promise((resolve) => setTimeout(resolve, durationMs));
}
