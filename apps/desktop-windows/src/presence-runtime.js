import { createPlainEnglishResult } from "../../../packages/shared-types/src/index.js";
import {
  mapSyncFailure,
  upsertFirestoreDevice
} from "../../../packages/sync-engine/src/index.js";

export function createWindowsDesktopPresenceRuntime({
  syncEngine,
  accountId,
  deviceId,
  deviceLabel,
  agentVersion = "0.0.0-product",
  preferredPromptMode = "guided",
  firestore = null,
  now = () => new Date().toISOString()
}) {
  let lastPresence = null;

  return {
    getState,
    start,
    heartbeat
  };

  function getState() {
    return lastPresence;
  }

  async function start() {
    lastPresence = await syncWindowsDesktopPresence({
      syncEngine,
      accountId,
      deviceId,
      deviceLabel,
      agentVersion,
      preferredPromptMode,
      firestore,
      lifecycle: "start",
      now
    });

    return lastPresence;
  }

  async function heartbeat({
    currentQueueItemId = undefined,
    currentSessionId = undefined
  } = {}) {
    lastPresence = await syncWindowsDesktopPresence({
      syncEngine,
      accountId,
      deviceId,
      deviceLabel,
      agentVersion,
      preferredPromptMode,
      currentQueueItemId:
        currentQueueItemId === undefined
          ? lastPresence?.device?.currentQueueItemId ?? null
          : currentQueueItemId,
      currentSessionId:
        currentSessionId === undefined
          ? lastPresence?.device?.currentSessionId ?? null
          : currentSessionId,
      firestore,
      lifecycle: "heartbeat",
      now
    });

    return lastPresence;
  }
}

async function syncWindowsDesktopPresence({
  syncEngine,
  accountId,
  deviceId,
  deviceLabel,
  agentVersion,
  preferredPromptMode,
  currentQueueItemId = undefined,
  currentSessionId = undefined,
  firestore,
  lifecycle,
  now
}) {
  const snapshot = syncEngine.getSnapshot();
  const existingDevice = snapshot.devices.find((entry) => entry.deviceId === deviceId) || null;
  const timestamp = now();
  const device = {
    deviceId,
    ownerUid: accountId,
    platform: "windows",
    label: deviceLabel,
    agentVersion,
    status: "online",
    preferredPromptMode,
    currentQueueItemId: currentQueueItemId === undefined ? existingDevice?.currentQueueItemId ?? null : currentQueueItemId,
    currentSessionId: currentSessionId === undefined ? existingDevice?.currentSessionId ?? null : currentSessionId,
    online: true,
    lastHeartbeatAt: timestamp,
    createdAt: existingDevice?.createdAt || timestamp,
    updatedAt: timestamp
  };

  try {
    await upsertFirestoreDevice({
      accountId,
      device,
      firestore
    });
  } catch (error) {
    return {
      status: lifecycle === "heartbeat" ? "retrying" : "blocked",
      device,
      syncSnapshot: syncEngine.noteFailure(error),
      result: mapSyncFailure(error)
    };
  }

  const syncSnapshot = syncEngine.upsertLocalDevice(device);
  const isRefresh = Boolean(existingDevice);
  const status = lifecycle === "heartbeat" ? "heartbeat" : isRefresh ? "refreshed" : "registered";

  return {
    status,
    device,
    syncSnapshot,
    result: createPlainEnglishResult({
      kind: "success",
      title: status === "registered" ? "This PC is connected" : status === "refreshed" ? "This PC is still connected" : "This PC is staying connected",
      message: status === "heartbeat"
        ? "DeskPilot refreshed this PC so it stays visible to your account."
        : "DeskPilot linked this PC to your account and saved its current status.",
      nextStep: status === "heartbeat"
        ? "You can leave DeskPilot open or let it run quietly in the background."
        : "Continue with permissions or leave DeskPilot running in the background."
    })
  };
}
