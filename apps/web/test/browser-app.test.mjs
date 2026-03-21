import assert from "node:assert/strict";
import test from "node:test";

import {
  createInitialRemoteControlState,
  resolveRemoteControlStartDevice,
  measureFrameDelayMs,
  measureSocketRttMs,
  shouldRecycleRemotePeerConnectionState
} from "../src/browser-app.js";

test("browser remote control state starts with empty internal latency metrics", () => {
  const remoteControlState = createInitialRemoteControlState({
    qualityMode: "high"
  });

  assert.equal(remoteControlState.qualityMode, "high");
  assert.equal(remoteControlState.isStartingSession, false);
  assert.equal(remoteControlState.requestedDeviceId, null);
  assert.equal(remoteControlState.requestedDeviceLabel, null);
  assert.equal(remoteControlState.startError, null);
  assert.equal(remoteControlState.transportMetrics, null);
  assert.deepEqual(remoteControlState.viewerMetrics, {
    frameDelayMs: null,
    socketRttMs: null
  });
});

test("browser latency helpers measure frame and socket timing without widening the UI state", () => {
  const originalNow = Date.now;
  Date.now = () => 2000;

  try {
    assert.equal(measureFrameDelayMs("1970-01-01T00:00:01.500Z"), 500);
    assert.equal(measureSocketRttMs(1700), 300);
    assert.equal(measureSocketRttMs(null), null);
  } finally {
    Date.now = originalNow;
  }
});

test("browser transport recycles stale peer states before the next negotiation", () => {
  assert.equal(shouldRecycleRemotePeerConnectionState("connected"), false);
  assert.equal(shouldRecycleRemotePeerConnectionState("failed"), true);
  assert.equal(shouldRecycleRemotePeerConnectionState("disconnected"), true);
  assert.equal(shouldRecycleRemotePeerConnectionState("closed"), true);
});

test("remote control start prefers the freshest online host over a stale online ghost record", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const target = resolveRemoteControlStartDevice({
      preferredDeviceId: null,
      devices: [
        {
          deviceId: "mac-stale",
          status: "online",
          lastHeartbeatAt: "2026-03-18T13:31:20.270Z",
          updatedAt: "2026-03-18T13:31:20.270Z"
        },
        {
          deviceId: "mac-fresh",
          status: "online",
          lastHeartbeatAt: "2026-03-18T22:31:40.716Z",
          updatedAt: "2026-03-18T22:31:40.716Z"
        }
      ]
    });

    assert.equal(target?.deviceId, "mac-fresh");
  } finally {
    Date.now = originalNow;
  }
});
