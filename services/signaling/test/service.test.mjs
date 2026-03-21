import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { WebSocket } from "ws";

import { createTransportMessage, createTransportUrl } from "../../../packages/protocol/src/index.js";
import { createSignalingService } from "../src/index.js";

function createPersistedSessionHarness() {
  const sessions = new Map();
  const service = createSignalingService({
    loadPersistedSession: async ({ accountId, sessionId }) => sessions.get(`${accountId}:${sessionId}`) || null,
    listPersistedSessions: async ({ accountId }) =>
      [...sessions.entries()]
        .filter(([key]) => key.startsWith(`${accountId}:`))
        .map(([, session]) => structuredClone(session)),
    persistSession: async ({ accountId, sessionId, session }) => {
      sessions.set(`${accountId}:${sessionId}`, structuredClone(session));
    }
  });

  return {
    service,
    sessions
  };
}

function requestJson({ port, method, path, body, authorization = null }) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: {
          "content-type": "application/json",
          ...(authorization ? { authorization } : {})
        }
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          resolve({
            statusCode: response.statusCode,
            body: JSON.parse(Buffer.concat(chunks).toString("utf8"))
          });
        });
      }
    );

    request.on("error", reject);

    if (body) {
      request.write(JSON.stringify(body));
    }

    request.end();
  });
}

function requestRaw({ port, method, path, authorization = null, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: {
          ...(authorization ? { authorization } : {}),
          ...headers
        }
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          resolve({
            statusCode: response.statusCode,
            headers: response.headers,
            bodyText: Buffer.concat(chunks).toString("utf8")
          });
        });
      }
    );

    request.on("error", reject);

    if (body) {
      request.write(body);
    }

    request.end();
  });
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

test("health endpoint returns a healthy signaling shell response", async () => {
  const { service } = createPersistedSessionHarness();
  const started = await service.start();

  try {
    const response = await requestJson({
      port: started.port,
      method: "GET",
      path: "/health"
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.ok, true);
    assert.equal(response.body.service, "deskpilot-signaling");
  } finally {
    await started.close();
  }
});

test("session join rejects unauthenticated requests", async () => {
  const { service } = createPersistedSessionHarness();
  const started = await service.start();

  try {
    const response = await requestJson({
      port: started.port,
      method: "POST",
      path: "/sessions/join",
      body: {
        accountId: "acct-1",
        deviceId: "device-1",
        sessionId: "session-1",
        mode: "prompt"
      }
    });

    assert.equal(response.statusCode, 401);
    assert.equal(response.body.ok, false);
  } finally {
    await started.close();
  }
});

test("session join stays account scoped for authenticated requests", async () => {
  const { service, sessions } = createPersistedSessionHarness();
  const started = await service.start();

  try {
    const response = await requestJson({
      port: started.port,
      method: "POST",
      path: "/sessions/join",
      authorization: "Bearer acct-1",
      body: {
        accountId: "acct-1",
        deviceId: "device-1",
        sessionId: "session-1",
        mode: "prompt"
      }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.ok, true);
    assert.equal(response.body.session.accountId, "acct-1");
    assert.equal(service.getSessionCount(), 1);
    assert.equal(sessions.get("acct-1:session-1").status, "ready");
  } finally {
    await started.close();
  }
});

test("session join answers browser preflight with CORS headers", async () => {
  const { service } = createPersistedSessionHarness();
  const started = await service.start();

  try {
    const response = await requestRaw({
      port: started.port,
      method: "OPTIONS",
      path: "/sessions/join",
      headers: {
        origin: "http://127.0.0.1:4173",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type"
      }
    });

    assert.equal(response.statusCode, 204);
    assert.equal(response.headers["access-control-allow-origin"], "*");
    assert.match(String(response.headers["access-control-allow-methods"] || ""), /POST/);
    assert.match(String(response.headers["access-control-allow-headers"] || ""), /authorization/i);
  } finally {
    await started.close();
  }
});

test("persisted session lifecycle keeps session state queryable across join, reconnect, and stop", async () => {
  const { service, sessions } = createPersistedSessionHarness();

  const joined = await service.joinPersistedSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1",
    mode: "prompt"
  });

  assert.equal(joined.ok, true);
  assert.equal(sessions.get("acct-1:session-1").status, "ready");

  const announced = await service.announcePersistedStream({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1"
  });

  assert.equal(announced.ok, true);
  assert.equal(sessions.get("acct-1:session-1").status, "active");

  const disconnected = await service.disconnectPersistedStream({
    accountId: "acct-1",
    sessionId: "session-1"
  });

  assert.equal(disconnected.ok, false);
  assert.equal(disconnected.statusCode, 503);
  assert.equal(sessions.get("acct-1:session-1").status, "reconnecting");

  const stopped = await service.stopPersistedStream({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    sessionId: "session-1"
  });

  assert.equal(stopped.ok, true);
  assert.equal(sessions.get("acct-1:session-1").status, "completed");
  assert.equal(service.getSessionCount(), 0);
});

test("persisted session state can be patched with runtime quality fields", async () => {
  const { service, sessions } = createPersistedSessionHarness();

  await service.joinPersistedSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-quality-1",
    mode: "remote_control"
  });

  const updated = await service.updatePersistedSessionState({
    accountId: "acct-1",
    sessionId: "session-quality-1",
    patch: {
      captureState: "live",
      controlState: "control_ready",
      qualityLabel: "balanced",
      previewMessage: "DeskPilot is sharing this host with live frames and active control."
    }
  });

  assert.equal(updated.ok, true);
  assert.equal(sessions.get("acct-1:session-quality-1").captureState, "live");
  assert.equal(sessions.get("acct-1:session-quality-1").controlState, "control_ready");
  assert.equal(sessions.get("acct-1:session-quality-1").qualityLabel, "balanced");
});

test("realtime transport relays WebRTC signaling, host frames, and transport-state updates", async () => {
  const { service } = createPersistedSessionHarness();
  const started = await service.start();

  try {
    await service.joinPersistedSession({
      authenticatedAccountId: "acct-1",
      accountId: "acct-1",
      deviceId: "device-1",
      sessionId: "session-transport-1",
      mode: "remote_control"
    });
    await service.announcePersistedStream({
      authenticatedAccountId: "acct-1",
      accountId: "acct-1",
      deviceId: "device-1",
      sessionId: "session-transport-1"
    });

    const origin = `http://127.0.0.1:${started.port}`;
    const host = new WebSocket(createTransportUrl({
      origin,
      accountId: "acct-1",
      sessionId: "session-transport-1",
      role: "host",
      authenticatedAccountId: "acct-1",
      deviceId: "device-1",
      requestedTransport: "webrtc"
    }));

    await waitForSocketMessage(host, "transport_ready");

    const viewer = new WebSocket(createTransportUrl({
      origin,
      accountId: "acct-1",
      sessionId: "session-transport-1",
      role: "viewer",
      authenticatedAccountId: "acct-1",
      requestedTransport: "webrtc"
    }));

    await waitForSocketMessage(viewer, "transport_ready");
    const offerPromise = waitForSocketMessage(viewer, "transport_signal");

    host.send(JSON.stringify(createTransportMessage({
      type: "transport_signal",
      body: {
        sessionId: "session-transport-1",
        signalType: "offer",
        description: {
          type: "offer",
          sdp: "fake-offer"
        }
      }
    })));

    const offer = await offerPromise;
    assert.equal(offer.body.signalType, "offer");
    assert.equal(offer.body.description.sdp, "fake-offer");
    assert.equal(offer.body.signalSequence, 1);
    assert.equal(offer.body.sourceRole, "host");

    const answerPromise = waitForSocketMessage(host, "transport_signal");
    viewer.send(JSON.stringify(createTransportMessage({
      type: "transport_signal",
      body: {
        sessionId: "session-transport-1",
        signalType: "answer",
        description: {
          type: "answer",
          sdp: "fake-answer"
        }
      }
    })));

    const answer = await answerPromise;
    assert.equal(answer.body.signalType, "answer");
    assert.equal(answer.body.description.sdp, "fake-answer");
    assert.equal(answer.body.signalSequence, 2);
    assert.equal(answer.body.sourceRole, "viewer");

    viewer.send(JSON.stringify(createTransportMessage({
      type: "transport_quality",
      body: {
        sessionId: "session-transport-1",
        qualityMode: "low"
      }
    })));
    host.send(JSON.stringify(createTransportMessage({
      type: "transport_media_state",
      body: {
        sessionId: "session-transport-1",
        requestedTransport: "webrtc",
        transportProtocol: "webrtc",
        mediaState: "connected",
        transportProfile: {
          qualityMode: "low",
          adaptiveTier: "degraded",
          frameIntervalMs: 810,
          targetFps: 1,
          imageQuality: 0.35,
          maxBitrateKbps: 260,
          resolutionScale: 2.5
        },
        transportMetrics: {
          rttMs: 95,
          availableOutgoingBitrateKbps: 650,
          packetLossRatio: 0.02,
          inputDelayMs: 18,
          sampledAtMs: 1730000000000
        }
      }
    })));
    const framePromise = waitForSocketMessage(viewer, "transport_frame");

    host.send(JSON.stringify(createTransportMessage({
      type: "transport_frame",
      body: {
        sessionId: "session-transport-1",
        frameId: "frame-1",
        capturedAt: "2026-03-18T08:00:00.000Z",
        contentType: "image/jpeg",
        sizeBytes: 12,
        dataBase64: Buffer.from("hello deskpilot").toString("base64")
      }
    })));

    const frame = await framePromise;
    const transportSnapshot = service.getTransportSnapshot({
      accountId: "acct-1",
      sessionId: "session-transport-1"
    });

    assert.equal(frame.body.frameId, "frame-1");
    assert.equal(frame.body.contentType, "image/jpeg");
    assert.equal(transportSnapshot.hostConnected, true);
    assert.equal(transportSnapshot.viewerCount, 1);
    assert.equal(transportSnapshot.activeTransport, "webrtc");
    assert.equal(transportSnapshot.requestedTransport, "webrtc");
    assert.equal(transportSnapshot.qualityMode, "low");
    assert.equal(transportSnapshot.transportProfile.adaptiveTier, "degraded");
    assert.equal(transportSnapshot.transportProfile.maxBitrateKbps, 260);
    assert.equal(transportSnapshot.transportMetrics.rttMs, 95);
    assert.equal(transportSnapshot.transportMetrics.inputDelayMs, 18);

    host.send(JSON.stringify(createTransportMessage({
      type: "transport_media_state",
      body: {
        sessionId: "session-transport-1",
        requestedTransport: "webrtc",
        transportProtocol: "webrtc",
        mediaState: "fallback"
      }
    })));
    await waitForSocketMessage(viewer, "transport_status");
    const fallbackSnapshot = service.getTransportSnapshot({
      accountId: "acct-1",
      sessionId: "session-transport-1"
    });
    assert.equal(fallbackSnapshot.activeTransport, "websocket");

    host.close();
    viewer.close();
  } finally {
    await started.close();
  }
});

test("runtime reconnect patches refresh the signal timestamp and normalize reconnect status", async () => {
  const sessions = new Map();
  const timestamps = [
    "2026-03-17T10:00:00.000Z",
    "2026-03-17T10:00:01.000Z",
    "2026-03-17T10:00:02.000Z"
  ];
  const service = createSignalingService({
    now: () => timestamps.shift() || "2026-03-17T10:00:03.000Z",
    loadPersistedSession: async ({ accountId, sessionId }) => sessions.get(`${accountId}:${sessionId}`) || null,
    persistSession: async ({ accountId, sessionId, session }) => {
      sessions.set(`${accountId}:${sessionId}`, structuredClone(session));
    }
  });

  await service.joinPersistedSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-runtime-1",
    mode: "remote_control"
  });
  await service.announcePersistedStream({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-runtime-1"
  });

  const updated = await service.updatePersistedSessionState({
    accountId: "acct-1",
    sessionId: "session-runtime-1",
    patch: {
      controlState: "paused",
      qualityLabel: "recovering",
      previewMessage: "DeskPilot is reconnecting this host."
    }
  });

  assert.equal(updated.ok, true);
  assert.equal(sessions.get("acct-1:session-runtime-1").status, "reconnecting");
  assert.equal(
    sessions.get("acct-1:session-runtime-1").lastSignalAt,
    sessions.get("acct-1:session-runtime-1").updatedAt
  );
});

test("runtime reconnect patches keep a live host session active when transport is already back", async () => {
  const sessions = new Map();
  const service = createSignalingService({
    loadPersistedSession: async ({ accountId, sessionId }) => sessions.get(`${accountId}:${sessionId}`) || null,
    persistSession: async ({ accountId, sessionId, session }) => {
      sessions.set(`${accountId}:${sessionId}`, structuredClone(session));
    }
  });

  await service.joinPersistedSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-runtime-2",
    mode: "remote_control"
  });
  await service.announcePersistedStream({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-runtime-2"
  });

  const updated = await service.updatePersistedSessionState({
    accountId: "acct-1",
    sessionId: "session-runtime-2",
    patch: {
      transportState: "live",
      transportHostConnected: true,
      controlState: "paused",
      qualityLabel: "recovering",
      previewMessage: "DeskPilot is connected and waiting for the first fresh host frame."
    }
  });

  assert.equal(updated.ok, true);
  assert.equal(sessions.get("acct-1:session-runtime-2").status, "active");
  assert.equal(sessions.get("acct-1:session-runtime-2").transportHostConnected, true);
});

test("stale persisted sessions can be swept into a failed terminal state", async () => {
  const sessions = new Map();
  const timestamps = [
    "2026-03-17T08:00:00.000Z",
    "2026-03-17T08:00:01.000Z",
    "2026-03-17T08:10:00.000Z",
    "2026-03-17T08:10:01.000Z",
    "2026-03-17T08:10:02.000Z"
  ];
  const service = createSignalingService({
    now: () => timestamps.shift() || "2026-03-17T08:10:03.000Z",
    loadPersistedSession: async ({ accountId, sessionId }) => sessions.get(`${accountId}:${sessionId}`) || null,
    listPersistedSessions: async ({ accountId }) =>
      [...sessions.entries()]
        .filter(([key]) => key.startsWith(`${accountId}:`))
        .map(([, session]) => structuredClone(session)),
    persistSession: async ({ accountId, sessionId, session }) => {
      sessions.set(`${accountId}:${sessionId}`, structuredClone(session));
    }
  });

  await service.joinPersistedSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-stale-1",
    mode: "prompt"
  });

  const sweep = await service.sweepStaleSessions({
    accountId: "acct-1",
    staleAfterMs: 60 * 1000
  });

  assert.equal(sweep.sweptCount, 1);
  assert.equal(sweep.failedCount, 0);
  assert.equal(sessions.get("acct-1:session-stale-1").status, "failed");
  assert.equal(sessions.get("acct-1:session-stale-1").errorCode, "session_stale");
});

test("stale reconnecting sessions can be swept from persisted storage after a restart", async () => {
  const sessions = new Map([
    ["acct-1:session-reconnect-1", {
      sessionId: "session-reconnect-1",
      ownerUid: "acct-1",
      queueItemId: "queue-1",
      deviceId: "device-1",
      status: "reconnecting",
      mode: "remote_control",
      title: "Front Desk reconnect",
      previewMessage: "DeskPilot is still trying to reconnect.",
      errorCode: "signal_connection_lost",
      errorMessage: "DeskPilot is waiting for the signaling path to return.",
      startedAt: "2026-03-17T08:00:00.000Z",
      endedAt: null,
      lastSignalAt: "2026-03-17T08:01:00.000Z",
      updatedAt: "2026-03-17T08:01:00.000Z"
    }]
  ]);
  const service = createSignalingService({
    now: () => "2026-03-17T08:10:00.000Z",
    loadPersistedSession: async ({ accountId, sessionId }) => sessions.get(`${accountId}:${sessionId}`) || null,
    listPersistedSessions: async ({ accountId }) =>
      [...sessions.entries()]
        .filter(([key]) => key.startsWith(`${accountId}:`))
        .map(([, session]) => structuredClone(session)),
    persistSession: async ({ accountId, sessionId, session }) => {
      sessions.set(`${accountId}:${sessionId}`, structuredClone(session));
    }
  });

  const sweep = await service.sweepStaleSessions({
    accountId: "acct-1",
    staleAfterMs: 60 * 1000
  });

  assert.equal(sweep.sweptCount, 1);
  assert.equal(sessions.get("acct-1:session-reconnect-1").status, "failed");
  assert.match(
    sessions.get("acct-1:session-reconnect-1").previewMessage,
    /stopped waiting for this reconnect/i
  );
});
