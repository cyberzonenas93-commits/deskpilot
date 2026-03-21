import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

import wrtc from "@roamhq/wrtc";

import { resolveTransportIceServers } from "../packages/protocol/src/index.js";
import {
  findTurnserverBinary,
  renderTurnConfig,
  resolveTurnRuntimeConfig
} from "./turn-runtime.mjs";

const {
  RTCPeerConnection
} = wrtc;

const runtimeConfig = resolveTurnRuntimeConfig(process.env);
const iceServers = resolveTransportIceServers({
  env: {
    DESKPILOT_TURN_URLS: runtimeConfig.turnUrls,
    DESKPILOT_TURN_USERNAME: runtimeConfig.username,
    DESKPILOT_TURN_CREDENTIAL: runtimeConfig.credential
  },
  includeDefaultStun: false
});
const usingLocalTurn = process.env.DESKPILOT_TURN_USE_EXISTING !== "true";
const turnserverBinary = findTurnserverBinary();

let turnProcess = null;
let renderedConfigPath = null;

try {
  if (usingLocalTurn) {
    if (!turnserverBinary) {
      throw new Error(
        "DeskPilot could not find `turnserver`. Install coturn with Homebrew or set DESKPILOT_TURN_USE_EXISTING=true plus live TURN env values."
      );
    }

    renderedConfigPath = writeTempTurnConfig();
    turnProcess = spawnTurnserver({
      binary: turnserverBinary,
      configPath: renderedConfigPath
    });
    await waitForPort({
      host: runtimeConfig.listenIp,
      port: Number(runtimeConfig.port)
    });
  } else if (!iceServers.length) {
    throw new Error(
      "DeskPilot could not find TURN relay config. Set DESKPILOT_TURN_URLS, DESKPILOT_TURN_USERNAME, and DESKPILOT_TURN_CREDENTIAL."
    );
  }

  const result = await verifyRelayConnection({
    iceServers
  });

  assert.equal(result.leftRelayCandidate, true);
  assert.equal(result.rightRelayCandidate, true);
  assert.equal(result.connected, true);
  console.log("turn relay smoke passed.");
  console.log(`DeskPilot opened a relay-only peer connection with ${result.candidateCount} relay candidates.`);
  process.exit(0);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (turnProcess) {
    turnProcess.kill("SIGTERM");
    await wait(250);
  }

  if (renderedConfigPath) {
    fs.rmSync(renderedConfigPath, {
      force: true
    });
  }
}

function writeTempTurnConfig() {
  const tempPath = path.join(os.tmpdir(), `deskpilot-turn-${process.pid}.conf`);
  fs.writeFileSync(tempPath, renderTurnConfig(runtimeConfig));
  return tempPath;
}

function spawnTurnserver({
  binary,
  configPath
}) {
  const child = spawn(binary, [
    "-c",
    configPath
  ], {
    stdio: [
      "ignore",
      "pipe",
      "pipe"
    ]
  });
  let startupError = "";

  child.stderr.on("data", (buffer) => {
    startupError += buffer.toString("utf8");
  });

  child.on("exit", (code) => {
    if (code && code !== 0) {
      console.error(`DeskPilot TURN exited early with code ${code}.`);
      if (startupError.trim()) {
        console.error(startupError.trim());
      }
    }
  });

  return child;
}

async function verifyRelayConnection({
  iceServers
}) {
  const leftPeer = new RTCPeerConnection({
    iceServers,
    iceTransportPolicy: "relay"
  });
  const rightPeer = new RTCPeerConnection({
    iceServers,
    iceTransportPolicy: "relay"
  });
  const gatheredCandidates = {
    left: [],
    right: []
  };
  const dataChannelReady = createDeferred();
  const dataEcho = createDeferred();

  try {
    leftPeer.onicecandidate = ({ candidate }) => {
      if (!candidate) {
        return;
      }

      const jsonCandidate = candidate.toJSON ? candidate.toJSON() : candidate;
      gatheredCandidates.left.push(jsonCandidate);
      void rightPeer.addIceCandidate(jsonCandidate).catch(() => {});
    };
    rightPeer.onicecandidate = ({ candidate }) => {
      if (!candidate) {
        return;
      }

      const jsonCandidate = candidate.toJSON ? candidate.toJSON() : candidate;
      gatheredCandidates.right.push(jsonCandidate);
      void leftPeer.addIceCandidate(jsonCandidate).catch(() => {});
    };

    const channel = leftPeer.createDataChannel("deskpilot-turn-check", {
      ordered: true
    });
    channel.onopen = () => {
      dataChannelReady.resolve();
      channel.send("deskpilot-turn-check");
    };
    channel.onmessage = ({ data }) => {
      if (data === "deskpilot-turn-ack") {
        dataEcho.resolve();
      }
    };

    rightPeer.ondatachannel = ({ channel: remoteChannel }) => {
      remoteChannel.onmessage = ({ data }) => {
        if (data === "deskpilot-turn-check") {
          remoteChannel.send("deskpilot-turn-ack");
        }
      };
    };

    const offer = await leftPeer.createOffer();
    await leftPeer.setLocalDescription(offer);
    await rightPeer.setRemoteDescription(leftPeer.localDescription);
    const answer = await rightPeer.createAnswer();
    await rightPeer.setLocalDescription(answer);
    await leftPeer.setRemoteDescription(rightPeer.localDescription);

    await Promise.all([
      waitForConnectionState(leftPeer, "connected"),
      waitForConnectionState(rightPeer, "connected"),
      waitForDeferred(dataChannelReady, "relay data channel"),
      waitForDeferred(dataEcho, "relay echo")
    ]);

    return {
      connected: true,
      leftRelayCandidate: gatheredCandidates.left.some(isRelayCandidate),
      rightRelayCandidate: gatheredCandidates.right.some(isRelayCandidate),
      candidateCount: gatheredCandidates.left.length + gatheredCandidates.right.length
    };
  } finally {
    try {
      leftPeer.close();
    } catch {}

    try {
      rightPeer.close();
    } catch {}
  }
}

function isRelayCandidate(candidate) {
  if (candidate?.type === "relay") {
    return true;
  }

  return typeof candidate?.candidate === "string" && candidate.candidate.includes(" typ relay ");
}

function createDeferred() {
  let resolve = () => {};
  let reject = () => {};
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return {
    promise,
    resolve,
    reject
  };
}

async function waitForDeferred(deferred, label, timeoutMs = 8000) {
  const timer = setTimeout(() => {
    deferred.reject(new Error(`Timed out waiting for ${label}.`));
  }, timeoutMs);

  try {
    return await deferred.promise;
  } finally {
    clearTimeout(timer);
  }
}

async function waitForConnectionState(peerConnection, expectedState, timeoutMs = 8000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (peerConnection.connectionState === expectedState) {
      return;
    }

    await wait(25);
  }

  throw new Error(`Timed out waiting for relay connection state ${expectedState}.`);
}

async function waitForPort({
  host,
  port
}, timeoutMs = 8000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const open = await new Promise((resolve) => {
      const socket = net.createConnection({
        host,
        port
      });
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => {
        socket.destroy();
        resolve(false);
      });
    });

    if (open) {
      return;
    }

    await wait(100);
  }

  throw new Error(`DeskPilot could not reach TURN on ${host}:${port}.`);
}

function wait(durationMs) {
  return new Promise((resolve) => setTimeout(resolve, durationMs));
}
