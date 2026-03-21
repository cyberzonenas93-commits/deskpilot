import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc } from "firebase/firestore";

import { createFirestoreAgentQueueExecutor } from "../packages/agent-sdk/src/index.js";
import {
  createMacHostPresenceRuntime,
  createMacLiveSessionRuntime,
  persistMacArtifactMetadata
} from "../apps/desktop-mac/src/index.js";
import {
  createWindowsHostPresenceRuntime,
  createWindowsLiveSessionRuntime,
  persistWindowsArtifactMetadata
} from "../apps/desktop-windows/src/index.js";
import {
  createWebPromptRequestEnvelope,
  renderDeviceDetailFromFirestore,
  renderPlainEnglishFeedFromFirestore,
  renderPromptUiFromFirestore,
  renderSessionHistoryFromFirestore,
  submitWebPrompt
} from "../apps/web/src/index.js";
import { renderBrowserRuntimeView } from "../apps/web/src/browser-runtime.js";
import { createPlainEnglishResult } from "../packages/shared-types/src/index.js";
import {
  createSyncEngine,
  createFirestoreAccountSync,
  resolveOwnerDownloadTarget,
  sweepStaleDevicePresence,
  sweepStaleQueueClaims
} from "../packages/sync-engine/src/index.js";
import { createSignalingService } from "../services/signaling/src/index.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(packageRoot, "..");
const rulesPath = path.join(repoRoot, "firestore.rules");

const accountId = "acct-smoke-1";
const macDeviceId = "mac-host-smoke-1";
const windowsDeviceId = "windows-host-smoke-1";
const macSessionId = "mac-session-smoke-1";
const windowsSessionId = "windows-session-smoke-1";
const queueItemId = "smoke-prompt-1";
const staleClaimedQueueItemId = "stale-claimed-smoke-1";
const staleRunningQueueItemId = "stale-running-smoke-1";
const staleDeviceId = "stale-device-smoke-1";
const staleSessionId = "stale-session-smoke-1";

const { host, port } = readEmulatorHost();
const projectId = process.env.GCLOUD_PROJECT || process.env.DESKPILOT_FIREBASE_PROJECT_ID || "deskpilot-emulator-smoke";

const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: {
    host,
    port,
    rules: fs.readFileSync(rulesPath, "utf8")
  }
});

try {
  await testEnv.clearFirestore();

  const ownerFirestore = testEnv.authenticatedContext(accountId).firestore();
  await seedOwnerAccount(ownerFirestore);

  const macPresenceRuntime = createMacHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId }),
    accountId,
    deviceId: macDeviceId,
    deviceLabel: "Front Desk Mac",
    firestore: ownerFirestore,
    now: createClock([
      "2026-03-17T08:00:00.000Z",
      "2026-03-17T08:01:00.000Z",
      "2026-03-17T08:02:00.000Z",
      "2026-03-17T08:03:00.000Z"
    ])
  });
  const windowsPresenceRuntime = createWindowsHostPresenceRuntime({
    syncEngine: createSyncEngine({ accountId }),
    accountId,
    deviceId: windowsDeviceId,
    deviceLabel: "Back Office PC",
    firestore: ownerFirestore,
    now: createClock([
      "2026-03-17T08:10:00.000Z",
      "2026-03-17T08:11:00.000Z",
      "2026-03-17T08:12:00.000Z",
      "2026-03-17T08:13:00.000Z"
    ])
  });

  await macPresenceRuntime.start();
  await macPresenceRuntime.heartbeat({
    currentQueueItemId: queueItemId
  });
  await windowsPresenceRuntime.start();
  await windowsPresenceRuntime.heartbeat({
    currentQueueItemId: queueItemId
  });

  const requestEnvelope = createWebPromptRequestEnvelope({
    accountId,
    deviceId: macDeviceId,
    prompt: "Check both hosts and save the next step in plain English.",
    messageId: queueItemId,
    createdAt: "2026-03-17T08:20:00.000Z"
  });
  const submitted = await submitWebPrompt({
    requestEnvelope,
    firestore: ownerFirestore,
    now: () => "2026-03-17T08:20:00.000Z"
  });

  const signalingService = createSignalingService({
    loadPersistedSession: ({ accountId, sessionId }) =>
      withServiceFirestore(testEnv, async (serviceFirestore) => {
        const snapshot = await getDoc(doc(serviceFirestore, "accounts", accountId, "sessions", sessionId));
        return snapshot.exists() ? snapshot.data() : null;
      }),
    listPersistedSessions: ({ accountId }) =>
      withServiceFirestore(testEnv, async (serviceFirestore) => {
        const snapshot = await getDocs(collection(serviceFirestore, "accounts", accountId, "sessions"));
        return snapshot.docs.map((entry) => entry.data());
      }),
    persistSession: ({ accountId, sessionId, session }) =>
      withServiceFirestore(testEnv, async (serviceFirestore) => {
        await setDoc(doc(serviceFirestore, "accounts", accountId, "sessions", sessionId), session);
      })
  });

  const macSessionRuntime = createMacLiveSessionRuntime({
    signalingService,
    presenceRuntime: macPresenceRuntime,
    authenticatedAccountId: accountId,
    accountId,
    deviceId: macDeviceId,
    sessionId: macSessionId
  });
  const windowsSessionRuntime = createWindowsLiveSessionRuntime({
    signalingService,
    presenceRuntime: windowsPresenceRuntime,
    authenticatedAccountId: accountId,
    accountId,
    deviceId: windowsDeviceId,
    sessionId: windowsSessionId
  });

  await macSessionRuntime.start();
  await macSessionRuntime.reconnect();
  await macSessionRuntime.stop();
  await windowsSessionRuntime.start();
  await windowsSessionRuntime.reconnect();
  await windowsSessionRuntime.stop();

  const macArtifact = await persistMacArtifactMetadata({
    authenticatedAccountId: accountId,
    accountId,
    deviceId: macDeviceId,
    sessionId: macSessionId,
    queueItemId,
    relativePath: "captures/mac-after-fix.png",
    contentType: "image/png",
    sizeBytes: 2048,
    firestore: ownerFirestore,
    now: () => "2026-03-17T08:30:00.000Z"
  });
  const windowsArtifact = await persistWindowsArtifactMetadata({
    authenticatedAccountId: accountId,
    accountId,
    deviceId: windowsDeviceId,
    sessionId: windowsSessionId,
    queueItemId,
    relativePath: "captures/windows-after-fix.png",
    contentType: "image/png",
    sizeBytes: 2048,
    firestore: ownerFirestore,
    now: () => "2026-03-17T08:31:00.000Z"
  });

  assert.equal(macArtifact.ok, true);
  assert.equal(windowsArtifact.ok, true);

  const agentExecutor = createFirestoreAgentQueueExecutor({
    accountId,
    deviceId: macDeviceId,
    firestore: ownerFirestore,
    syncEngine: createSyncEngine({ accountId }),
    now: createClock([
      "2026-03-17T08:40:00.000Z",
      "2026-03-17T08:41:00.000Z",
      "2026-03-17T08:42:00.000Z",
      "2026-03-17T08:43:00.000Z",
      "2026-03-17T08:44:00.000Z",
      "2026-03-17T08:45:00.000Z"
    ])
  });

  const execution = await agentExecutor.runNextQueuedPromptWork({
    handler: async ({ reportProgress }) => {
      await reportProgress("DeskPilot is checking the Mac and Windows hosts now.");

      return createPlainEnglishResult({
        kind: "success",
        title: "Reply ready",
        message: "Both hosts are connected and the next check is saved in your account.",
        nextStep: "Open the saved session history or device file when you want more detail."
      });
    }
  });

  assert.equal(execution.ok, true);
  assert.equal(execution.status, "completed");
  assert.match(execution.responseEnvelope.payload.responseText, /Both hosts are connected/i);

  const accountSync = createFirestoreAccountSync({
    accountId,
    firestore: ownerFirestore
  });
  const snapshot = await accountSync.syncOnce();
  const queueEvents = await withServiceFirestore(testEnv, async (serviceFirestore) => {
    const querySnapshot = await getDocs(collection(serviceFirestore, "accounts", accountId, "queueItems", queueItemId, "events"));
    return querySnapshot.docs.map((entry) => entry.data());
  });

  assert.equal(snapshot.devices.length, 2);
  assert.equal(snapshot.sessions.length, 2);
  assert.equal(snapshot.sessions.filter((session) => session.status === "completed").length, 2);
  assert.equal(snapshot.queueItems.length, 1);
  assert.equal(snapshot.queueItems[0].status, "completed");
  assert.match(snapshot.queueItems[0].summary, /Both hosts are connected/i);
  assert.equal(snapshot.uploads.length, 2);
  assert.equal(queueEvents.length, 4);
  assert.equal(snapshot.account.deviceCount, 2);
  assert.equal(snapshot.account.activeSessionCount, 0);
  assert.equal(snapshot.account.queueDepth, 0);

  const macSavedFile = snapshot.uploads.find((upload) => upload.displayName === "mac-after-fix.png");
  assert.ok(macSavedFile, "DeskPilot expected the mac artifact metadata in the synced snapshot.");

  const downloadTarget = resolveOwnerDownloadTarget({
    accountId,
    upload: macSavedFile
  });

  assert.equal(downloadTarget.displayName, "mac-after-fix.png");
  assert.equal(downloadTarget.uploadKind, "artifact");
  assert.match(downloadTarget.path, /accounts\/acct-smoke-1\/artifacts\/mac-session-smoke-1/i);

  const promptHtml = await renderPromptUiFromFirestore({
    accountId,
    requestEnvelope: submitted.requestEnvelope,
    firestore: ownerFirestore
  });
  const historyHtml = await renderSessionHistoryFromFirestore({
    accountId,
    firestore: ownerFirestore
  });
  const feedHtml = await renderPlainEnglishFeedFromFirestore({
    accountId,
    firestore: ownerFirestore
  });
  const deviceHtml = await renderDeviceDetailFromFirestore({
    accountId,
    deviceId: macDeviceId,
    firestore: ownerFirestore
  });
  const liveFeedHtml = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/feed/",
    account: snapshot.account,
    syncSnapshot: snapshot,
    uploadState: {
      activeDownloadId: null
    },
    user: {
      email: "smoke@deskpilot.dev"
    }
  });
  const liveSessionHtml = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/session/",
    account: snapshot.account,
    syncSnapshot: snapshot,
    uploadState: {
      activeDownloadId: null
    },
    user: {
      email: "smoke@deskpilot.dev"
    }
  });

  assert.match(promptHtml, /Reply ready/);
  assert.match(promptHtml, /Both hosts are connected and the next check is saved in your account/);
  assert.match(historyHtml, /Session history/);
  assert.match(historyHtml, /mac-after-fix\.png/);
  assert.match(feedHtml, /Activity feed/);
  assert.match(feedHtml, /Help request is complete/);
  assert.match(deviceHtml, /mac-after-fix\.png/);
  assert.doesNotMatch(deviceHtml, /accounts\/acct-smoke-1\/artifacts/i);
  assert.match(liveFeedHtml, /data-action="download-upload"/);
  assert.match(liveFeedHtml, /saved files/i);
  assert.match(liveSessionHtml, /windows-after-fix\.png/);
  assert.doesNotMatch(liveFeedHtml, /accounts\/acct-smoke-1\/(artifacts|uploads)/i);

  await withServiceFirestore(testEnv, async (serviceFirestore) => {
    await setDoc(doc(serviceFirestore, "accounts", accountId, "queueItems", staleClaimedQueueItemId), {
      queueItemId: staleClaimedQueueItemId,
      ownerUid: accountId,
      requesterUid: accountId,
      deviceId: macDeviceId,
      status: "claimed",
      priority: 1,
      summary: "DeskPilot is waiting for a worker to start this prompt.",
      claimLeaseUntil: "2026-03-17T08:10:00.000Z",
      claimedAt: "2026-03-17T08:05:00.000Z",
      createdAt: "2026-03-17T08:00:00.000Z",
      updatedAt: "2026-03-17T08:05:00.000Z"
    });

    await setDoc(doc(serviceFirestore, "accounts", accountId, "queueItems", staleRunningQueueItemId), {
      queueItemId: staleRunningQueueItemId,
      ownerUid: accountId,
      requesterUid: accountId,
      deviceId: windowsDeviceId,
      status: "in_progress",
      priority: 1,
      summary: "DeskPilot was waiting on a worker reply.",
      claimLeaseUntil: "2026-03-17T08:12:00.000Z",
      claimedAt: "2026-03-17T08:06:00.000Z",
      createdAt: "2026-03-17T08:01:00.000Z",
      updatedAt: "2026-03-17T08:06:00.000Z"
    });

    await setDoc(doc(serviceFirestore, "accounts", accountId, "sessions", staleSessionId), {
      sessionId: staleSessionId,
      ownerUid: accountId,
      deviceId: macDeviceId,
      status: "reconnecting",
      mode: "remote_control",
      title: "Stale reconnect session",
      previewMessage: "DeskPilot is waiting for this host to come back.",
      errorCode: null,
      errorMessage: null,
      startedAt: "2026-03-17T08:00:00.000Z",
      endedAt: null,
      lastSignalAt: "2026-03-17T08:03:00.000Z",
      updatedAt: "2026-03-17T08:03:00.000Z"
    });
  });

  await setDoc(doc(ownerFirestore, "accounts", accountId, "devices", staleDeviceId), {
    deviceId: staleDeviceId,
    ownerUid: accountId,
    label: "Stale helper device",
    platform: "mac",
    agentVersion: "0.0.0",
    status: "online",
    online: true,
    currentSessionId: staleSessionId,
    currentQueueItemId: staleRunningQueueItemId,
    lastHeartbeatAt: "2026-03-17T08:04:00.000Z",
    createdAt: "2026-03-17T08:00:00.000Z",
    updatedAt: "2026-03-17T08:04:00.000Z"
  });
  await refreshLiveDeviceHeartbeat(ownerFirestore, macDeviceId, "2026-03-17T08:19:30.000Z");
  await refreshLiveDeviceHeartbeat(ownerFirestore, windowsDeviceId, "2026-03-17T08:19:30.000Z");

  const queueCleanup = await sweepStaleQueueClaims({
    accountId,
    firestore: ownerFirestore,
    staleAfterMs: 60 * 1000,
    now: () => "2026-03-17T08:20:00.000Z"
  });
  const deviceCleanup = await sweepStaleDevicePresence({
    accountId,
    firestore: ownerFirestore,
    staleAfterMs: 60 * 1000,
    now: () => "2026-03-17T08:20:00.000Z"
  });
  const sessionCleanup = await signalingService.sweepStaleSessions({
    accountId,
    staleAfterMs: 60 * 1000
  });

  const staleClaimedQueueItem = (await getDoc(doc(ownerFirestore, "accounts", accountId, "queueItems", staleClaimedQueueItemId))).data();
  const staleRunningQueueItem = (await getDoc(doc(ownerFirestore, "accounts", accountId, "queueItems", staleRunningQueueItemId))).data();
  const staleDevice = (await getDoc(doc(ownerFirestore, "accounts", accountId, "devices", staleDeviceId))).data();
  const staleSession = await signalingService.readPersistedSession({
    accountId,
    sessionId: staleSessionId
  });

  assert.equal(queueCleanup.repairedCount, 2);
  assert.equal(staleClaimedQueueItem.status, "queued");
  assert.equal(staleClaimedQueueItem.claimLeaseUntil, null);
  assert.equal(staleRunningQueueItem.status, "failed");
  assert.equal(staleRunningQueueItem.errorCode, "claim_stale");
  assert.match(staleRunningQueueItem.summary, /needs another try/i);

  assert.equal(deviceCleanup.cleanedCount, 1);
  assert.equal(staleDevice.status, "needs_attention");
  assert.equal(staleDevice.online, false);

  assert.equal(sessionCleanup.sweptCount, 1);
  assert.equal(staleSession.status, "failed");
  assert.equal(staleSession.errorCode, "session_stale");
  assert.match(staleSession.previewMessage, /stopped waiting for this reconnect/i);

  console.log("emulator product smoke passed.");
} finally {
  await testEnv.cleanup();
}

function readEmulatorHost() {
  const rawHost = process.env.FIRESTORE_EMULATOR_HOST || process.env.DESKPILOT_FIRESTORE_EMULATOR_HOST;

  if (!rawHost) {
    throw new Error("DeskPilot needs FIRESTORE_EMULATOR_HOST before emulator product smoke can run.");
  }

  const [host = "127.0.0.1", portText = "8080"] = rawHost.split(":");
  const port = Number(portText);

  if (!Number.isInteger(port) || port < 1) {
    throw new Error(`Invalid Firestore emulator host: ${rawHost}`);
  }

  return {
    host,
    port
  };
}

async function seedOwnerAccount(firestore) {
  await setDoc(doc(firestore, "users", accountId), {
    ownerUid: accountId,
    email: "smoke@deskpilot.dev",
    displayName: "Smoke Owner",
    createdAt: "2026-03-17T07:50:00.000Z",
    updatedAt: "2026-03-17T07:50:00.000Z"
  });

  await setDoc(doc(firestore, "accounts", accountId), {
    ownerUid: accountId,
    label: "Smoke Account",
    plan: "starter",
    createdAt: "2026-03-17T07:50:00.000Z",
    updatedAt: "2026-03-17T07:50:00.000Z"
  });

  await setDoc(doc(firestore, "accounts", accountId, "settings", "app"), {
    ownerUid: accountId,
    defaultPromptMode: "guided",
    promptTone: "plain_english",
    permissionsNoticeAccepted: true,
    createdAt: "2026-03-17T07:50:00.000Z",
    updatedAt: "2026-03-17T07:50:00.000Z"
  });
}

async function refreshLiveDeviceHeartbeat(firestore, deviceId, updatedAt) {
  const deviceRef = doc(firestore, "accounts", accountId, "devices", deviceId);
  const snapshot = await getDoc(deviceRef);

  if (!snapshot.exists()) {
    throw new Error(`DeskPilot expected the device ${deviceId} before refreshing its heartbeat.`);
  }

  await setDoc(deviceRef, {
    ...snapshot.data(),
    status: "online",
    online: true,
    lastHeartbeatAt: updatedAt,
    updatedAt
  });
}

function createClock(timestamps) {
  const values = [...timestamps];
  const fallback = values[values.length - 1] || "2026-03-17T09:00:00.000Z";

  return () => values.shift() || fallback;
}

async function withServiceFirestore(testEnv, action) {
  let result;

  await testEnv.withSecurityRulesDisabled(async (context) => {
    result = await action(context.firestore());
  });

  return result;
}
