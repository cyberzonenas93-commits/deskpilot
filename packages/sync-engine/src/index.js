import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  setDoc
} from "firebase/firestore";

import { parseEnvelope } from "../../protocol/src/index.js";
import {
  createPlainEnglishResult,
  isTerminalQueueItemStatus,
  isTerminalSessionStatus
} from "../../shared-types/src/index.js";
import {
  createClientAuth,
  createClientFirestore,
  createClientStorage,
  createFirebaseClientApp,
  readFirebaseRuntimeEnv
} from "./firebase.js";
export {
  createClientAuth,
  createClientFirestore,
  createClientStorage,
  createFirebaseClientApp,
  readFirebaseRuntimeEnv
};

export function createSyncEngine({ accountId }) {
  const state = {
    accountId,
    account: null,
    devices: new Map(),
    queueItems: new Map(),
    sessions: new Map(),
    uploads: new Map(),
    lastProtocolMessageId: null,
    lastProtocolKind: null,
    lastSyncedAt: null,
    retryCount: 0,
    syncStatus: createPlainEnglishResult({
      kind: "info",
      title: "Waiting for account sync",
      message: "DeskPilot will load this account as soon as data is available.",
      nextStep: "Keep this screen open while the first sync starts.",
      details: []
    })
  };

  return {
    getSnapshot,
    applyRemoteSnapshot,
    upsertLocalDevice,
    upsertLocalQueueItem,
    upsertLocalSession,
    upsertLocalUpload,
    noteRetry,
    noteFailure,
    applyProtocolEnvelope
  };

  function getSnapshot() {
    return {
      accountId: state.accountId,
      account: state.account,
      devices: sortByUpdatedAt(state.devices),
      queueItems: sortByUpdatedAt(state.queueItems),
      sessions: sortByUpdatedAt(state.sessions),
      uploads: sortByUpdatedAt(state.uploads),
      lastProtocolMessageId: state.lastProtocolMessageId,
      lastProtocolKind: state.lastProtocolKind,
      lastSyncedAt: state.lastSyncedAt,
      retryCount: state.retryCount,
      syncStatus: state.syncStatus
    };
  }

  function applyRemoteSnapshot(input = {}) {
    const {
      account = null,
      receivedAt = new Date().toISOString()
    } = input;

    if (account && shouldReplace(state.account, account)) {
      state.account = account;
    }

    if (Object.prototype.hasOwnProperty.call(input, "devices")) {
      replaceRecords(state.devices, input.devices ?? [], "deviceId");
    }

    if (Object.prototype.hasOwnProperty.call(input, "queueItems")) {
      replaceRecords(state.queueItems, input.queueItems ?? [], "queueItemId");
    }

    if (Object.prototype.hasOwnProperty.call(input, "sessions")) {
      replaceRecords(state.sessions, input.sessions ?? [], "sessionId");
    }

    if (Object.prototype.hasOwnProperty.call(input, "uploads")) {
      replaceRecords(state.uploads, input.uploads ?? [], "uploadId");
    }

    state.lastSyncedAt = receivedAt;
    state.retryCount = 0;
    state.syncStatus = createPlainEnglishResult({
      kind: "success",
      title: "Account sync is up to date",
      message: "DeskPilot refreshed devices, queue items, and sessions for this account.",
      nextStep: "You can keep working while fresh updates continue in the background.",
      details: []
    });

    return getSnapshot();
  }

  function upsertLocalDevice(device) {
    mergeRecord(state.devices, device.deviceId, device);
    return getSnapshot();
  }

  function upsertLocalQueueItem(queueItem) {
    mergeRecord(state.queueItems, queueItem.queueItemId, queueItem);
    return getSnapshot();
  }

  function upsertLocalSession(session) {
    mergeRecord(state.sessions, session.sessionId, session);
    return getSnapshot();
  }

  function upsertLocalUpload(upload) {
    mergeRecord(state.uploads, upload.uploadId, upload);
    return getSnapshot();
  }

  function noteRetry(reason = "DeskPilot is reconnecting this account in the background.") {
    state.retryCount += 1;
    state.syncStatus = createPlainEnglishResult({
      kind: "info",
      title: "Trying account sync again",
      message: reason,
      nextStep: "You can keep using DeskPilot while it retries.",
      details: []
    });

    return getSnapshot();
  }

  function noteFailure(message = "DeskPilot could not refresh this account right now.") {
    state.syncStatus = mapSyncFailure(message);

    return getSnapshot();
  }

  function applyProtocolEnvelope(input) {
    const envelope = parseEnvelope(input);

    state.lastProtocolMessageId = envelope.messageId;
    state.lastProtocolKind = envelope.kind;

    if (envelope.kind === "prompt_response") {
      state.syncStatus = createPlainEnglishResult({
        kind: envelope.payload.result.kind,
        title: envelope.payload.result.title,
        message: envelope.payload.result.message,
        nextStep: envelope.payload.result.nextStep,
        details: envelope.payload.result.details
      });
    }

    return envelope;
  }
}

export function mapSyncFailure(error) {
  const text = normalizeSyncErrorText(error);

  if (includesPattern(text, ["permission-denied", "permission denied", "not authorized"])) {
    return createPlainEnglishResult({
      kind: "warning",
      title: "Access is still blocked",
      message: "DeskPilot could not read the latest account data because access is not allowed yet.",
      nextStep: "Check the signed-in account and the required permissions, then try again."
    });
  }

  if (includesPattern(text, ["failed-precondition", "missing index", "requires an index", "index"])) {
    return createPlainEnglishResult({
      kind: "warning",
      title: "DeskPilot needs one more database index",
      message: "A required account query is not ready yet, so the latest data could not load.",
      nextStep: "Finish the planned index setup, then try again."
    });
  }

  if (includesPattern(text, ["unavailable", "offline", "network", "timeout", "connection"])) {
    return createPlainEnglishResult({
      kind: "warning",
      title: "Connection was lost",
      message: "DeskPilot could not reach the latest account data.",
      nextStep: "Keep this device online while DeskPilot retries."
    });
  }

  return createPlainEnglishResult({
    kind: "warning",
    title: "Sync needs another try",
    message: "DeskPilot hit a retryable account problem and could not finish this refresh yet.",
    nextStep: "DeskPilot will retry automatically. You can also refresh this screen in a moment."
  });
}

export async function readFirestoreAccountSnapshot({
  accountId,
  firestore = null,
  loaders = null
}) {
  const resolvedLoaders = loaders || createFirestoreAccountLoaders({
    accountId,
    firestore: firestore || createClientFirestore()
  });
  const [
    userRecord,
    accountRecord,
    settingsRecord,
    devices,
    queueItems,
    sessions,
    uploads
  ] = await Promise.all([
    resolvedLoaders.loadUser(),
    resolvedLoaders.loadAccount(),
    resolvedLoaders.loadSettings ? resolvedLoaders.loadSettings() : Promise.resolve(null),
    resolvedLoaders.loadDevices(),
    resolvedLoaders.loadQueueItems(),
    resolvedLoaders.loadSessions(),
    resolvedLoaders.loadUploads()
  ]);

  return {
    account: buildAccountSummary({
      accountId,
      userRecord,
      accountRecord,
      settingsRecord,
      devices,
      queueItems,
      sessions,
      uploads
    }),
    devices,
    queueItems,
    sessions,
    uploads
  };
}

export function createFirestoreAccountSync({
  accountId,
  firestore = null,
  loaders = null,
  syncEngine = createSyncEngine({ accountId }),
  now = () => new Date().toISOString()
} = {}) {
  const resolvedLoaders = loaders || createFirestoreAccountLoaders({
    accountId,
    firestore: firestore || createClientFirestore()
  });
  const state = {
    stopListening: null,
    listeners: new Set()
  };

  return {
    getSnapshot: syncEngine.getSnapshot,
    syncOnce,
    subscribe,
    start,
    stop
  };

  async function syncOnce() {
    try {
      const remoteSnapshot = await readFirestoreAccountSnapshot({
        accountId,
        firestore,
        loaders: resolvedLoaders
      });

      const nextSnapshot = syncEngine.applyRemoteSnapshot({
        ...remoteSnapshot,
        receivedAt: now()
      });

      notifyListeners(nextSnapshot);
      return nextSnapshot;
    } catch (error) {
      const failureSnapshot = syncEngine.noteFailure(error);
      notifyListeners(failureSnapshot);
      return failureSnapshot;
    }
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("DeskPilot account sync subscriptions require a callback function.");
    }

    state.listeners.add(listener);
    listener(syncEngine.getSnapshot());

    return () => {
      state.listeners.delete(listener);
    };
  }

  function start() {
    if (state.stopListening) {
      return state.stopListening;
    }

    state.stopListening = resolvedLoaders.subscribe(
      () => {
        void syncOnce();
      },
      (error) => {
        syncEngine.noteFailure(error);
      }
    );

    void syncOnce();

    return state.stopListening;
  }

  function stop() {
    if (!state.stopListening) {
      return;
    }

    state.stopListening();
    state.stopListening = null;
  }

  function notifyListeners(snapshot) {
    for (const listener of state.listeners) {
      listener(snapshot);
    }
  }
}

export async function upsertFirestoreDevice({
  accountId,
  device,
  firestore = null,
  writeDevice = null
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can persist a device.");
  }

  if (!device?.deviceId) {
    throw new Error("DeskPilot needs a device id before it can persist a device.");
  }

  if (device.ownerUid && device.ownerUid !== accountId) {
    throw new Error("DeskPilot will not persist a device into a different account.");
  }

  const persistDevice = writeDevice || createFirestoreDeviceWriter({
    accountId,
    firestore: firestore || createClientFirestore()
  });

  await persistDevice(device);

  return device;
}

export async function ensureFirestoreAccountBootstrap({
  accountId,
  user,
  firestore = null,
  writeUser = null,
  writeAccount = null,
  writeSettings = null,
  now = () => new Date().toISOString()
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can bootstrap browser account docs.");
  }

  const timestamp = now();
  const displayName = summarizeDisplayName(user?.displayName, user?.email);
  const userRecord = {
    ownerUid: accountId,
    email: String(user?.email || ""),
    displayName,
    photoUrl: user?.photoUrl || user?.photoURL || "",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const accountRecord = {
    ownerUid: accountId,
    label: displayName || "DeskPilot account",
    plan: "starter",
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const settingsRecord = {
    ownerUid: accountId,
    defaultPromptMode: "guided",
    promptTone: "plain_english",
    permissionsNoticeAccepted: true,
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const resolvedFirestore = writeUser || writeAccount || writeSettings
    ? null
    : firestore || createClientFirestore();
  const persistUser = writeUser || createAccountDocumentWriter({
    accountId,
    collectionName: "users",
    documentId: accountId,
    firestore: resolvedFirestore
  });
  const persistAccount = writeAccount || createAccountDocumentWriter({
    accountId,
    collectionName: "accounts",
    documentId: accountId,
    firestore: resolvedFirestore
  });
  const persistSettings = writeSettings || createAccountDocumentWriter({
    accountId,
    collectionName: "accounts",
    documentId: accountId,
    nestedCollectionName: "settings",
    nestedDocumentId: "app",
    firestore: resolvedFirestore
  });

  await Promise.all([
    persistUser(userRecord),
    persistAccount(accountRecord),
    persistSettings(settingsRecord)
  ]);

  return {
    userRecord,
    accountRecord,
    settingsRecord
  };
}

export async function queuePromptRequest({
  request,
  firestore = null,
  queueItemId = null,
  commandId = null,
  writeQueueItem = null,
  writeCommand = null,
  now = () => new Date().toISOString()
}) {
  const envelope = parseEnvelope(request);

  if (envelope.kind !== "prompt_request") {
    throw new Error("DeskPilot can only persist prompt_request envelopes.");
  }

  if (!envelope.accountId || !envelope.deviceId) {
    throw new Error("DeskPilot needs an account and device before it can queue a prompt.");
  }

  const prompt = summarizePromptText(envelope.payload.prompt);
  const createdAt = envelope.createdAt || now();
  const resolvedQueueItemId = queueItemId || envelope.payload.queueItemId || envelope.messageId;
  const resolvedCommandId = commandId || `${resolvedQueueItemId}-command`;
  const queueItem = {
    queueItemId: resolvedQueueItemId,
    ownerUid: envelope.accountId,
    requesterUid: envelope.accountId,
    deviceId: envelope.deviceId,
    sessionId: envelope.sessionId || null,
    status: "queued",
    priority: promptModeToPriority(envelope.payload.mode),
    summary: prompt,
    errorCode: null,
    errorMessage: null,
    createdAt,
    updatedAt: createdAt,
    claimedAt: null,
    closedAt: null,
    claimLeaseUntil: null
  };
  const command = {
    ownerUid: envelope.accountId,
    deviceId: envelope.deviceId,
    commandType: "run_prompt",
    status: "queued",
    payload: {
      prompt: envelope.payload.prompt,
      mode: envelope.payload.mode,
      queueItemId: resolvedQueueItemId,
      messageId: envelope.messageId
    },
    createdAt,
    updatedAt: createdAt,
    errorCode: null,
    errorMessage: null
  };
  const resolvedFirestore = writeQueueItem || writeCommand ? null : firestore || createClientFirestore();
  const persistQueueItem = writeQueueItem || createQueueItemWriter({
    accountId: envelope.accountId,
    queueItemId: resolvedQueueItemId,
    firestore: resolvedFirestore
  });
  const persistCommand = writeCommand || createCommandWriter({
    accountId: envelope.accountId,
    deviceId: envelope.deviceId,
    commandId: resolvedCommandId,
    firestore: resolvedFirestore
  });

  await Promise.all([
    persistQueueItem(queueItem),
    persistCommand(command)
  ]);

  return {
    queueItemId: resolvedQueueItemId,
    commandId: resolvedCommandId,
    queueItem,
    command
  };
}

export async function writeFirestoreAccountProfile({
  accountId,
  email,
  displayName,
  photoUrl = "",
  accountLabel = null,
  plan = "starter",
  createdAt = null,
  firestore = null,
  writeUser = null,
  writeAccount = null,
  now = () => new Date().toISOString()
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can save profile details.");
  }

  const timestamp = now();
  const resolvedDisplayName = summarizeDisplayName(displayName, email);
  const baseCreatedAt = createdAt || timestamp;
  const userRecord = {
    ownerUid: accountId,
    email: String(email || ""),
    displayName: resolvedDisplayName,
    photoUrl: photoUrl || "",
    createdAt: baseCreatedAt,
    updatedAt: timestamp
  };
  const accountRecord = {
    ownerUid: accountId,
    label: String(accountLabel || resolvedDisplayName || "DeskPilot account"),
    plan: String(plan || "starter"),
    createdAt: baseCreatedAt,
    updatedAt: timestamp
  };
  const resolvedFirestore = writeUser || writeAccount ? null : firestore || createClientFirestore();
  const persistUser = writeUser || createAccountDocumentWriter({
    accountId,
    collectionName: "users",
    documentId: accountId,
    firestore: resolvedFirestore
  });
  const persistAccount = writeAccount || createAccountDocumentWriter({
    accountId,
    collectionName: "accounts",
    documentId: accountId,
    firestore: resolvedFirestore
  });

  await Promise.all([
    persistUser(userRecord),
    persistAccount(accountRecord)
  ]);

  return {
    userRecord,
    accountRecord
  };
}

export async function writeFirestoreAppSettings({
  accountId,
  defaultPromptMode = "guided",
  promptTone = "plain_english",
  permissionsNoticeAccepted = true,
  createdAt = null,
  firestore = null,
  writeSettings = null,
  now = () => new Date().toISOString()
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can save app settings.");
  }

  const timestamp = now();
  const settingsRecord = {
    ownerUid: accountId,
    defaultPromptMode,
    promptTone,
    permissionsNoticeAccepted,
    createdAt: createdAt || timestamp,
    updatedAt: timestamp
  };
  const persistSettings = writeSettings || createAccountDocumentWriter({
    accountId,
    collectionName: "accounts",
    documentId: accountId,
    nestedCollectionName: "settings",
    nestedDocumentId: "app",
    firestore: firestore || createClientFirestore()
  });

  await persistSettings(settingsRecord);

  return settingsRecord;
}

export async function readFirestoreQueuedPromptItems({
  accountId,
  firestore = null,
  loaders = null,
  statuses = ["queued"],
  deviceId = null,
  limit = 1
}) {
  const snapshot = await readFirestoreAccountSnapshot({
    accountId,
    firestore,
    loaders
  });
  const allowedStatuses = new Set(statuses);

  return snapshot.queueItems
    .filter((queueItem) =>
      allowedStatuses.has(queueItem.status)
      && (deviceId === null || queueItem.deviceId === deviceId)
    )
    .sort(compareQueuedPromptItems)
    .slice(0, limit);
}

export async function claimFirestoreQueueItem({
  accountId,
  queueItemId,
  firestore = null,
  claimQueueItem = null,
  expectedStatuses = ["queued", "claimed", "in_progress"],
  leaseMinutes = 10,
  now = () => new Date().toISOString()
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can claim queued work.");
  }

  if (!queueItemId) {
    throw new Error("DeskPilot needs a queue item id before it can claim queued work.");
  }

  const claimedAt = now();

  if (claimQueueItem) {
    return claimQueueItem({
      accountId,
      queueItemId,
      expectedStatuses,
      leaseMinutes,
      claimedAt
    });
  }

  const resolvedFirestore = firestore || createClientFirestore();
  const queueItemRef = doc(resolvedFirestore, "accounts", accountId, "queueItems", queueItemId);

  return runTransaction(resolvedFirestore, async (transaction) => {
    const snapshot = await transaction.get(queueItemRef);

    if (!snapshot.exists()) {
      return null;
    }

    const queueItem = {
      ...snapshot.data(),
      queueItemId: snapshot.data().queueItemId || snapshot.id
    };

    if (queueItem.ownerUid && queueItem.ownerUid !== accountId) {
      throw new Error("DeskPilot will not claim queued work from a different account.");
    }

    if (!isQueueItemClaimable(queueItem, claimedAt, expectedStatuses)) {
      return null;
    }

    const claimedQueueItem = createClaimedQueueItem({
      queueItem,
      claimedAt,
      leaseMinutes
    });

    transaction.set(queueItemRef, claimedQueueItem);
    return claimedQueueItem;
  });
}

export function isStaleQueueClaim(
  queueItem,
  asOf = new Date().toISOString(),
  staleAfterMs = 10 * 60 * 1000
) {
  if (!queueItem || !["claimed", "in_progress"].includes(queueItem.status)) {
    return false;
  }

  const currentTime = new Date(asOf).getTime();
  const leaseTime = queueItem.claimLeaseUntil
    ? new Date(queueItem.claimLeaseUntil).getTime()
    : Number.NaN;

  if (Number.isFinite(leaseTime)) {
    return leaseTime <= currentTime;
  }

  const referenceTime = new Date(
    queueItem.updatedAt || queueItem.claimedAt || queueItem.createdAt || ""
  ).getTime();

  if (!Number.isFinite(referenceTime) || !Number.isFinite(currentTime)) {
    return false;
  }

  return currentTime - referenceTime >= staleAfterMs;
}

export async function sweepStaleQueueClaims({
  accountId,
  firestore = null,
  loaders = null,
  writeQueueItem = null,
  staleAfterMs = 10 * 60 * 1000,
  now = () => new Date().toISOString()
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can sweep stale queue claims.");
  }

  const asOf = now();
  const queueItems = await readFirestoreQueuedPromptItems({
    accountId,
    firestore,
    loaders,
    statuses: ["claimed", "in_progress"],
    limit: Number.MAX_SAFE_INTEGER
  });
  const repairedQueueItems = [];

  for (const queueItem of queueItems) {
    if (!isStaleQueueClaim(queueItem, asOf, staleAfterMs)) {
      continue;
    }

    const nextQueueItem = queueItem.status === "claimed"
      ? {
          ...queueItem,
          status: "queued",
          claimLeaseUntil: null,
          claimedAt: null,
          errorCode: null,
          errorMessage: null,
          closedAt: null,
          updatedAt: asOf
        }
      : {
          ...queueItem,
          status: "failed",
          summary: "DeskPilot stopped hearing from the worker, so this prompt needs another try.",
          claimLeaseUntil: null,
          closedAt: asOf,
          errorCode: "claim_stale",
          errorMessage: "DeskPilot stopped hearing from the worker that owned this prompt claim.",
          updatedAt: asOf
        };

    const persistedQueueItem = await writeFirestoreQueueItem({
      accountId,
      queueItem: nextQueueItem,
      firestore,
      writeQueueItem
    });

    repairedQueueItems.push(persistedQueueItem);
  }

  return {
    repairedCount: repairedQueueItems.length,
    queueItems: repairedQueueItems
  };
}

export async function writeFirestoreQueueItem({
  accountId,
  queueItem,
  firestore = null,
  writeQueueItem = null
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can write a queue item.");
  }

  if (!queueItem?.queueItemId) {
    throw new Error("DeskPilot needs a queue item id before it can write a queue item.");
  }

  if (queueItem.ownerUid && queueItem.ownerUid !== accountId) {
    throw new Error("DeskPilot will not write a queue item into a different account.");
  }

  const persistQueueItem = writeQueueItem || createQueueItemWriter({
    accountId,
    queueItemId: queueItem.queueItemId,
    firestore: firestore || createClientFirestore()
  });

  await persistQueueItem(queueItem);

  return queueItem;
}

export async function appendFirestoreQueueItemEvent({
  accountId,
  queueItemId,
  event,
  eventId = null,
  firestore = null,
  writeEvent = null
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can write a queue event.");
  }

  if (!queueItemId) {
    throw new Error("DeskPilot needs a queue item id before it can write a queue event.");
  }

  if (!event?.eventType) {
    throw new Error("DeskPilot needs an event type before it can write a queue event.");
  }

  if (!event?.message) {
    throw new Error("DeskPilot needs an event message before it can write a queue event.");
  }

  const createdAt = event.createdAt || new Date().toISOString();
  const queueEvent = {
    ownerUid: accountId,
    queueItemId,
    eventType: event.eventType,
    message: event.message,
    severity: event.severity || "info",
    createdAt
  };
  const persistEvent = writeEvent || createQueueItemEventWriter({
    accountId,
    queueItemId,
    eventId: eventId || createQueueEventId(queueItemId, event.eventType, createdAt),
    firestore: firestore || createClientFirestore()
  });

  await persistEvent(queueEvent);

  return queueEvent;
}

export async function writeFirestoreUpload({
  accountId,
  upload,
  firestore = null,
  writeUpload = null
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can write upload metadata.");
  }

  if (!upload?.uploadId) {
    throw new Error("DeskPilot needs an upload id before it can write upload metadata.");
  }

  if (!upload?.path) {
    throw new Error("DeskPilot needs a storage path before it can write upload metadata.");
  }

  if (upload.ownerUid && upload.ownerUid !== accountId) {
    throw new Error("DeskPilot will not write upload metadata into a different account.");
  }

  validateUploadPath({
    accountId,
    upload
  });

  const persistUpload = writeUpload || createUploadWriter({
    accountId,
    uploadId: upload.uploadId,
    firestore: firestore || createClientFirestore()
  });

  await persistUpload(upload);

  return upload;
}

export function isStaleDevicePresence(
  device,
  asOf = new Date().toISOString(),
  staleAfterMs = 2 * 60 * 1000
) {
  if (!device || !["online", "connecting"].includes(device.status)) {
    return false;
  }

  if (!device.lastHeartbeatAt) {
    return false;
  }

  const currentTime = new Date(asOf).getTime();
  const lastHeartbeatTime = new Date(device.lastHeartbeatAt).getTime();

  if (!Number.isFinite(currentTime) || !Number.isFinite(lastHeartbeatTime)) {
    return false;
  }

  return currentTime - lastHeartbeatTime >= staleAfterMs;
}

export async function sweepStaleDevicePresence({
  accountId,
  firestore = null,
  loaders = null,
  readDevices = null,
  writeDevice = null,
  staleAfterMs = 2 * 60 * 1000,
  now = () => new Date().toISOString()
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can sweep stale device presence.");
  }

  const asOf = now();
  const devices = readDevices
    ? await readDevices({ accountId })
    : loaders?.loadDevices
      ? await loaders.loadDevices()
      : (await readFirestoreAccountSnapshot({
          accountId,
          firestore,
          loaders
        })).devices;
  const downgradedDevices = [];

  for (const device of devices) {
    if (!isStaleDevicePresence(device, asOf, staleAfterMs)) {
      continue;
    }

    const nextDevice = {
      ...device,
      status: "needs_attention",
      online: false,
      updatedAt: asOf
    };
    const persistedDevice = await upsertFirestoreDevice({
      accountId,
      device: nextDevice,
      firestore,
      writeDevice
    });

    downgradedDevices.push(persistedDevice);
  }

  return {
    cleanedCount: downgradedDevices.length,
    devices: downgradedDevices
  };
}

export function createOwnerUploadPlan({
  accountId,
  deviceId,
  fileName,
  contentType = "application/octet-stream",
  sizeBytes = 0,
  sessionId = null,
  queueItemId = null,
  uploadId = null,
  now = () => new Date().toISOString()
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can build an upload plan.");
  }

  if (!deviceId) {
    throw new Error("DeskPilot needs a device id before it can build an upload plan.");
  }

  const displayName = String(fileName || "").trim();

  if (!displayName) {
    throw new Error("DeskPilot needs a file name before it can build an upload plan.");
  }

  const createdAt = now();
  const safeFileName = sanitizeUploadFileName(displayName);
  const resolvedUploadId = uploadId || createUploadId(deviceId, safeFileName, createdAt);
  const path = `accounts/${accountId}/uploads/${deviceId}/${safeFileName}`;
  const upload = {
    uploadId: resolvedUploadId,
    ownerUid: accountId,
    deviceId,
    sessionId,
    queueItemId,
    uploadKind: "upload",
    displayName,
    path,
    contentType,
    sizeBytes,
    status: "uploading",
    errorCode: null,
    errorMessage: null,
    createdAt,
    updatedAt: createdAt
  };

  validateUploadPath({
    accountId,
    upload
  });

  return {
    uploadId: resolvedUploadId,
    path,
    upload
  };
}

export function resolveOwnerDownloadTarget({
  accountId,
  upload
}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can resolve a saved file.");
  }

  if (!upload?.uploadId) {
    throw new Error("DeskPilot needs a saved file id before it can resolve a download.");
  }

  if (!upload?.path) {
    throw new Error("DeskPilot needs the saved file metadata before it can resolve a download.");
  }

  if (upload.ownerUid && upload.ownerUid !== accountId) {
    throw new Error("DeskPilot will not resolve a saved file from a different account.");
  }

  validateUploadPath({
    accountId,
    upload
  });

  if (upload.status && upload.status !== "available") {
    throw new Error("DeskPilot can only open saved files after the upload is available.");
  }

  return {
    uploadId: upload.uploadId,
    displayName: String(upload.displayName || upload.uploadId),
    path: upload.path,
    contentType: upload.contentType || "application/octet-stream",
    deviceId: upload.deviceId || null,
    queueItemId: upload.queueItemId || null,
    sessionId: upload.sessionId || null,
    uploadKind: upload.uploadKind || "upload"
  };
}

export function hasActiveQueueClaimLease(queueItem, asOf) {
  if (!queueItem?.claimLeaseUntil) {
    return false;
  }

  return queueItem.claimLeaseUntil > asOf;
}

export function isQueueItemClaimable(
  queueItem,
  asOf = new Date().toISOString(),
  expectedStatuses = ["queued", "claimed", "in_progress"]
) {
  if (!queueItem) {
    return false;
  }

  if (!expectedStatuses.includes(queueItem.status)) {
    return false;
  }

  return !hasActiveQueueClaimLease(queueItem, asOf);
}

export function createClaimedQueueItem({
  queueItem,
  claimedAt = new Date().toISOString(),
  leaseMinutes = 10
}) {
  if (!queueItem?.queueItemId) {
    throw new Error("DeskPilot needs queue item data before it can build a claim.");
  }

  return {
    ...queueItem,
    status: "claimed",
    claimedAt: shouldRefreshQueueClaimTimestamp(queueItem, claimedAt) ? claimedAt : queueItem.claimedAt || claimedAt,
    claimLeaseUntil: addMinutesToTimestamp(claimedAt, leaseMinutes),
    updatedAt: claimedAt
  };
}

function mergeRecord(map, key, nextRecord) {
  const currentRecord = map.get(key);

  if (!currentRecord || shouldReplace(currentRecord, nextRecord)) {
    map.set(key, nextRecord);
  }
}

function replaceRecords(map, records, keyField) {
  const nextMap = new Map();

  for (const record of records) {
    const key = record[keyField];
    const currentRecord = map.get(key);
    nextMap.set(key, shouldReplace(currentRecord, record) ? record : currentRecord);
  }

  map.clear();

  for (const [key, value] of nextMap.entries()) {
    map.set(key, value);
  }
}

function shouldReplace(currentRecord, nextRecord) {
  if (!currentRecord) {
    return true;
  }

  return (nextRecord.updatedAt ?? "") >= (currentRecord.updatedAt ?? "");
}

function sortByUpdatedAt(map) {
  return [...map.values()].sort((left, right) =>
    (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "")
  );
}

function normalizeSyncErrorText(error) {
  if (typeof error === "string") {
    return error.toLowerCase();
  }

  if (error instanceof Error) {
    return `${error.name} ${error.message}`.toLowerCase();
  }

  if (error && typeof error === "object") {
    return `${error.code || ""} ${error.message || ""}`.toLowerCase();
  }

  return "";
}

function includesPattern(text, patterns) {
  return patterns.some((pattern) => text.includes(pattern));
}

function createFirestoreAccountLoaders({ accountId, firestore }) {
  if (!firestore) {
    throw new Error("DeskPilot needs a Firestore instance before it can read account data.");
  }

  const userRef = doc(firestore, "users", accountId);
  const accountRef = doc(firestore, "accounts", accountId);
  const settingsRef = doc(firestore, "accounts", accountId, "settings", "app");
  const devicesRef = collection(firestore, "accounts", accountId, "devices");
  const queueItemsRef = collection(firestore, "accounts", accountId, "queueItems");
  const sessionsRef = collection(firestore, "accounts", accountId, "sessions");
  const uploadsRef = collection(firestore, "accounts", accountId, "uploads");

  return {
    async loadUser() {
      return mapDocumentSnapshot(await getDoc(userRef));
    },
    async loadAccount() {
      return mapDocumentSnapshot(await getDoc(accountRef));
    },
    async loadSettings() {
      return mapDocumentSnapshot(await getDoc(settingsRef));
    },
    async loadDevices() {
      return mapQuerySnapshot(await getDocs(devicesRef), "deviceId");
    },
    async loadQueueItems() {
      return mapQuerySnapshot(await getDocs(queueItemsRef), "queueItemId");
    },
    async loadSessions() {
      return mapQuerySnapshot(await getDocs(sessionsRef), "sessionId");
    },
    async loadUploads() {
      return mapQuerySnapshot(await getDocs(uploadsRef), "uploadId");
    },
    subscribe(onChange, onError = () => {}) {
      const unsubscribers = [
        onSnapshot(userRef, onChange, onError),
        onSnapshot(accountRef, onChange, onError),
        onSnapshot(settingsRef, onChange, onError),
        onSnapshot(devicesRef, onChange, onError),
        onSnapshot(queueItemsRef, onChange, onError),
        onSnapshot(sessionsRef, onChange, onError),
        onSnapshot(uploadsRef, onChange, onError)
      ];

      return () => {
        for (const unsubscribe of unsubscribers) {
          unsubscribe();
        }
      };
    }
  };
}

function createFirestoreDeviceWriter({ accountId, firestore }) {
  if (!firestore) {
    throw new Error("DeskPilot needs a Firestore instance before it can write a device.");
  }

  return async (device) => {
    const deviceRef = doc(firestore, "accounts", accountId, "devices", device.deviceId);
    await setDoc(deviceRef, device);
  };
}

function createQueueItemWriter({ accountId, queueItemId, firestore }) {
  if (!firestore) {
    throw new Error("DeskPilot needs a Firestore instance before it can write a queue item.");
  }

  return async (queueItem) => {
    const queueItemRef = doc(firestore, "accounts", accountId, "queueItems", queueItemId);
    await setDoc(queueItemRef, queueItem);
  };
}

function createCommandWriter({ accountId, deviceId, commandId, firestore }) {
  if (!firestore) {
    throw new Error("DeskPilot needs a Firestore instance before it can write a command.");
  }

  return async (command) => {
    const commandRef = doc(firestore, "accounts", accountId, "devices", deviceId, "commands", commandId);
    await setDoc(commandRef, command);
  };
}

function createQueueItemEventWriter({ accountId, queueItemId, eventId, firestore }) {
  if (!firestore) {
    throw new Error("DeskPilot needs a Firestore instance before it can write a queue event.");
  }

  return async (queueEvent) => {
    const eventRef = doc(
      firestore,
      "accounts",
      accountId,
      "queueItems",
      queueItemId,
      "events",
      eventId
    );
    await setDoc(eventRef, queueEvent);
  };
}

function createUploadWriter({ accountId, uploadId, firestore }) {
  if (!firestore) {
    throw new Error("DeskPilot needs a Firestore instance before it can write upload metadata.");
  }

  return async (upload) => {
    const uploadRef = doc(firestore, "accounts", accountId, "uploads", uploadId);
    await setDoc(uploadRef, upload);
  };
}

function createAccountDocumentWriter({
  accountId,
  collectionName,
  documentId,
  nestedCollectionName = null,
  nestedDocumentId = null,
  firestore
}) {
  if (!firestore) {
    throw new Error("DeskPilot needs a Firestore instance before it can write browser account docs.");
  }

  return async (record) => {
    const targetRef = nestedCollectionName && nestedDocumentId
      ? doc(firestore, collectionName, documentId, nestedCollectionName, nestedDocumentId)
      : doc(firestore, collectionName, documentId);
    const existingSnapshot = await getDoc(targetRef);
    const createdAt = existingSnapshot.exists() ? existingSnapshot.data().createdAt || record.createdAt : record.createdAt;

    await setDoc(targetRef, {
      ...record,
      createdAt
    });
  };
}

function createQueueEventId(queueItemId, eventType, createdAt) {
  return `${queueItemId}-${eventType}-${createdAt}`.replace(/[^a-zA-Z0-9-_]/g, "-");
}

function createUploadId(deviceId, safeFileName, createdAt) {
  return `${deviceId}-${createdAt}-${safeFileName}`.replace(/[^a-zA-Z0-9-_]/g, "-");
}

function summarizePromptText(prompt) {
  const normalized = String(prompt || "").trim().replace(/\s+/g, " ");

  if (!normalized) {
    throw new Error("DeskPilot needs prompt text before it can queue prompt work.");
  }

  if (normalized.length <= 120) {
    return normalized;
  }

  return `${normalized.slice(0, 117)}...`;
}

function summarizeDisplayName(displayName, email) {
  const normalizedDisplayName = String(displayName || "").trim();

  if (normalizedDisplayName) {
    return normalizedDisplayName;
  }

  const normalizedEmail = String(email || "").trim();

  if (!normalizedEmail) {
    return "DeskPilot owner";
  }

  const [emailName = "DeskPilot owner"] = normalizedEmail.split("@");
  return emailName
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase()) || "DeskPilot owner";
}

function sanitizeUploadFileName(fileName) {
  const normalized = String(fileName || "").trim().replace(/\s+/g, "-");
  const sanitized = normalized.replace(/[^a-zA-Z0-9._-]/g, "-");

  return sanitized || "upload.bin";
}

function promptModeToPriority(mode) {
  switch (mode) {
    case "quick_reply":
      return 1;
    case "handoff":
      return 3;
    case "guided":
    default:
      return 2;
  }
}

function compareQueuedPromptItems(left, right) {
  const priorityDelta = (right.priority ?? 0) - (left.priority ?? 0);

  if (priorityDelta !== 0) {
    return priorityDelta;
  }

  const createdDelta = (left.createdAt ?? "").localeCompare(right.createdAt ?? "");

  if (createdDelta !== 0) {
    return createdDelta;
  }

  return (left.updatedAt ?? "").localeCompare(right.updatedAt ?? "");
}

function buildAccountSummary({
  accountId,
  userRecord,
  accountRecord,
  settingsRecord,
  devices,
  queueItems,
  sessions,
  uploads = []
}) {
  const hasAccountData = Boolean(
    accountRecord
    || userRecord
    || settingsRecord
    || devices.length
    || queueItems.length
    || sessions.length
    || uploads.length
  );

  if (!hasAccountData) {
    return null;
  }

  const timestamps = [
    accountRecord?.createdAt,
    userRecord?.createdAt,
    settingsRecord?.createdAt,
    accountRecord?.updatedAt,
    userRecord?.updatedAt,
    settingsRecord?.updatedAt,
    ...devices.map((device) => device.updatedAt),
    ...queueItems.map((queueItem) => queueItem.updatedAt),
    ...sessions.map((session) => session.updatedAt),
    ...uploads.map((upload) => upload.updatedAt)
  ].filter(Boolean);

  return {
    accountId,
    ownerUid: accountRecord?.ownerUid || userRecord?.ownerUid || accountId,
    label: accountRecord?.label || userRecord?.displayName || "DeskPilot account",
    plan: accountRecord?.plan || "starter",
    email: userRecord?.email || "",
    displayName: userRecord?.displayName || accountRecord?.label || "",
    settings: settingsRecord
      ? {
          defaultPromptMode: settingsRecord.defaultPromptMode || "guided",
          promptTone: settingsRecord.promptTone || "plain_english",
          permissionsNoticeAccepted: settingsRecord.permissionsNoticeAccepted !== false,
          createdAt: normalizeTimestampValue(settingsRecord.createdAt) || settingsRecord.createdAt || "",
          updatedAt: normalizeTimestampValue(settingsRecord.updatedAt) || settingsRecord.updatedAt || ""
        }
      : null,
    deviceCount: devices.length,
    activeSessionCount: sessions.filter((session) => !isTerminalSessionStatus(session.status)).length,
    queueDepth: queueItems.filter((queueItem) => !isTerminalQueueItemStatus(queueItem.status)).length,
    createdAt: pickEarliestTimestamp(timestamps),
    updatedAt: pickLatestTimestamp(timestamps)
  };
}

function mapDocumentSnapshot(snapshot) {
  if (!snapshot.exists()) {
    return null;
  }

  return {
    ...normalizeFirestoreValue(snapshot.data()),
    id: snapshot.id
  };
}

function mapQuerySnapshot(snapshot, idField) {
  return snapshot.docs.map((documentSnapshot) => ({
    ...normalizeFirestoreValue(documentSnapshot.data()),
    [idField]: normalizeFirestoreValue(documentSnapshot.data()[idField]) || documentSnapshot.id
  }));
}

function pickEarliestTimestamp(values) {
  const normalizedValues = values
    .map((value) => normalizeTimestampValue(value))
    .filter(Boolean);

  if (!normalizedValues.length) {
    return "";
  }

  return [...normalizedValues].sort((left, right) => left.localeCompare(right))[0];
}

function pickLatestTimestamp(values) {
  const normalizedValues = values
    .map((value) => normalizeTimestampValue(value))
    .filter(Boolean);

  if (!normalizedValues.length) {
    return "";
  }

  return [...normalizedValues].sort((left, right) => right.localeCompare(left))[0];
}

function normalizeFirestoreValue(value) {
  const normalizedTimestamp = normalizeTimestampValue(value);

  if (normalizedTimestamp) {
    return normalizedTimestamp;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => normalizeFirestoreValue(entry));
  }

  if (value && typeof value === "object" && value.constructor === Object) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, normalizeFirestoreValue(entry)])
    );
  }

  return value;
}

function normalizeTimestampValue(value) {
  if (!value) {
    return null;
  }

  if (typeof value === "string") {
    return value;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (typeof value?.toDate === "function") {
    return normalizeTimestampValue(value.toDate());
  }

  if (typeof value?._seconds === "number") {
    const millis = (value._seconds * 1000) + Math.floor((value._nanoseconds || 0) / 1000000);
    return new Date(millis).toISOString();
  }

  if (typeof value?.seconds === "number") {
    const millis = (value.seconds * 1000) + Math.floor((value.nanoseconds || 0) / 1000000);
    return new Date(millis).toISOString();
  }

  return null;
}

function validateUploadPath({ accountId, upload }) {
  const accountPrefix = `accounts/${accountId}/`;

  if (!String(upload.path).startsWith(accountPrefix)) {
    throw new Error("DeskPilot will not write upload metadata outside the signed-in account.");
  }

  if (upload.uploadKind === "artifact" && upload.sessionId) {
    const artifactPrefix = `accounts/${accountId}/artifacts/${upload.sessionId}/`;

    if (!String(upload.path).startsWith(artifactPrefix)) {
      throw new Error("DeskPilot artifact metadata must stay inside the owner-scoped session path.");
    }
  }

  if ((upload.uploadKind === "upload" || !upload.uploadKind) && upload.deviceId) {
    const uploadPrefix = `accounts/${accountId}/uploads/${upload.deviceId}/`;

    if (!String(upload.path).startsWith(uploadPrefix)) {
      throw new Error("DeskPilot upload metadata must stay inside the owner-scoped device path.");
    }
  }
}

function shouldRefreshQueueClaimTimestamp(queueItem, claimedAt) {
  if (!queueItem?.claimedAt) {
    return true;
  }

  return !hasActiveQueueClaimLease(queueItem, claimedAt);
}

function addMinutesToTimestamp(timestamp, minutes) {
  const date = new Date(timestamp);
  date.setMinutes(date.getMinutes() + minutes);
  return date.toISOString();
}
