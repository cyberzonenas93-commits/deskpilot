import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  adaptTransportProfile,
  commandTypes,
  defaultTransportIceServers,
  parseEnvelope,
  resolveTransportIceServers,
  protocolMessageKinds,
  remoteControlActions,
  serializeEnvelope,
  sessionSignalTypes,
  transportMessageTypes,
  transportProtocols
} from "../src/index.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixturesPath = path.join(packageRoot, "fixtures/envelopes.json");
const fixtures = JSON.parse(fs.readFileSync(fixturesPath, "utf8"));

test("protocol exposes the expected message vocabulary", () => {
  assert.ok(protocolMessageKinds.includes("command"));
  assert.ok(commandTypes.includes("browse_files"));
  assert.ok(sessionSignalTypes.includes("heartbeat"));
  assert.ok(transportMessageTypes.includes("transport_signal"));
  assert.ok(transportProtocols.includes("webrtc"));
  assert.ok(remoteControlActions.includes("key_down"));
});

test("fixture envelopes round-trip through parse and serialize", () => {
  for (const fixture of fixtures) {
    const parsed = parseEnvelope(serializeEnvelope(fixture));
    assert.deepEqual(parsed, fixture);
  }
});

test("protocol rejects unsupported message kinds", () => {
  assert.throws(
    () =>
      parseEnvelope({
        version: "1",
        kind: "unknown",
        messageId: "bad",
        accountId: "acct-1",
        deviceId: null,
        sessionId: null,
        createdAt: "2026-03-17T00:00:05.000Z",
        payload: {}
      }),
    /Unsupported protocol message kind/
  );
});

test("transport ice servers fall back to the default STUN server", () => {
  const iceServers = resolveTransportIceServers();

  assert.deepEqual(iceServers, [...defaultTransportIceServers]);
});

test("transport ice servers can resolve explicit STUN and TURN env config", () => {
  const iceServers = resolveTransportIceServers({
    env: {
      DESKPILOT_STUN_URLS: "stun:stun1.example.com:3478, stun:stun2.example.com:3478",
      DESKPILOT_TURN_URLS: "turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp",
      DESKPILOT_TURN_USERNAME: "deskpilot",
      DESKPILOT_TURN_CREDENTIAL: "top-secret"
    }
  });

  assert.deepEqual(iceServers, [
    {
      urls: [
        "stun:stun1.example.com:3478",
        "stun:stun2.example.com:3478"
      ]
    },
    {
      urls: [
        "turn:turn.example.com:3478?transport=udp",
        "turn:turn.example.com:3478?transport=tcp"
      ],
      username: "deskpilot",
      credential: "top-secret"
    }
  ]);
});

test("transport ice servers can read explicit runtime JSON", () => {
  const iceServers = resolveTransportIceServers({
    rawIceServers: JSON.stringify([
      {
        urls: ["stun:custom.example.com:3478"]
      },
      {
        urls: ["turn:relay.example.com:3478"],
        username: "viewer",
        credential: "credential"
      }
    ])
  });

  assert.deepEqual(iceServers, [
    {
      urls: ["stun:custom.example.com:3478"]
    },
    {
      urls: ["turn:relay.example.com:3478"],
      username: "viewer",
      credential: "credential"
    }
  ]);
});

test("adaptive transport profile degrades under constrained network metrics", () => {
  const profile = adaptTransportProfile({
    qualityMode: "balanced",
    metrics: {
      rttMs: 310,
      availableOutgoingBitrateKbps: 420,
      packetLossRatio: 0.11
    }
  });

  assert.equal(profile.qualityMode, "balanced");
  assert.equal(profile.adaptiveTier, "degraded");
  assert.equal(profile.targetFps, 3);
  assert.equal(profile.maxBitrateKbps, 378);
  assert.ok(profile.resolutionScale > 1.35);
  assert.ok(profile.frameIntervalMs > 280);
});

test("adaptive transport profile lifts gently when network health is strong", () => {
  const profile = adaptTransportProfile({
    qualityMode: "low",
    metrics: {
      rttMs: 42,
      availableOutgoingBitrateKbps: 900,
      packetLossRatio: 0.01
    }
  });

  assert.equal(profile.qualityMode, "low");
  assert.equal(profile.adaptiveTier, "healthy");
  assert.equal(profile.targetFps, 3);
  assert.ok(profile.maxBitrateKbps > 320);
  assert.ok(profile.resolutionScale < 2);
  assert.ok(profile.frameIntervalMs < 600);
});
