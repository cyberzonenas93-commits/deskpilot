import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  adaptTransportProfile,
  resolveTransportProfile
} from "../packages/protocol/src/index.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scenarios = [
  {
    label: "healthy-link",
    qualityMode: "balanced",
    metrics: {
      rttMs: 52,
      availableOutgoingBitrateKbps: 1800,
      packetLossRatio: 0.01
    },
    expect(profile) {
      assert.equal(profile.adaptiveTier, "healthy");
      assert.equal(profile.targetFps > resolveTransportProfile("balanced").targetFps, true);
      assert.equal(profile.resolutionScale < resolveTransportProfile("balanced").resolutionScale, true);
    }
  },
  {
    label: "high-latency",
    qualityMode: "balanced",
    metrics: {
      rttMs: 420,
      availableOutgoingBitrateKbps: 980,
      packetLossRatio: 0.01
    },
    expect(profile) {
      assert.equal(profile.adaptiveTier, "degraded");
      assert.equal(profile.frameIntervalMs > resolveTransportProfile("balanced").frameIntervalMs, true);
    }
  },
  {
    label: "packet-loss",
    qualityMode: "high",
    metrics: {
      rttMs: 110,
      availableOutgoingBitrateKbps: 1900,
      packetLossRatio: 0.12
    },
    expect(profile) {
      assert.equal(profile.adaptiveTier, "degraded");
      assert.equal(profile.imageQuality < resolveTransportProfile("high").imageQuality, true);
    }
  },
  {
    label: "low-bitrate",
    qualityMode: "high",
    metrics: {
      rttMs: 130,
      availableOutgoingBitrateKbps: 480,
      packetLossRatio: 0.02
    },
    expect(profile) {
      assert.equal(profile.adaptiveTier, "degraded");
      assert.equal(profile.maxBitrateKbps <= resolveTransportProfile("high").maxBitrateKbps, true);
      assert.equal(profile.resolutionScale > resolveTransportProfile("high").resolutionScale, true);
    }
  }
];

const summary = scenarios.map((scenario) => {
  const profile = adaptTransportProfile({
    qualityMode: scenario.qualityMode,
    metrics: scenario.metrics
  });
  scenario.expect(profile);

  return {
    label: scenario.label,
    tier: profile.adaptiveTier,
    targetFps: profile.targetFps,
    maxBitrateKbps: profile.maxBitrateKbps,
    resolutionScale: profile.resolutionScale
  };
});

execSync("node scripts/network-condition-smoke.mjs", {
  cwd: rootDir,
  stdio: "pipe"
});

console.log("network matrix smoke passed.");
for (const item of summary) {
  console.log(
    `${item.label}: ${item.tier} • ${item.targetFps} fps target • ${item.maxBitrateKbps} kbps • scale ${item.resolutionScale}`
  );
}
process.exit(0);
