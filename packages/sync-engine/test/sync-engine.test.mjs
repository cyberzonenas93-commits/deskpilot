import assert from "node:assert/strict";
import test from "node:test";

import {
  appendFirestoreQueueItemEvent,
  claimFirestoreQueueItem,
  createClaimedQueueItem,
  createOwnerUploadPlan,
  createFirestoreAccountSync,
  ensureFirestoreAccountBootstrap,
  hasActiveQueueClaimLease,
  isQueueItemClaimable,
  isStaleDevicePresence,
  isStaleQueueClaim,
  createSyncEngine,
  mapSyncFailure,
  queuePromptRequest,
  readFirestoreAccountSnapshot,
  readFirestoreQueuedPromptItems,
  resolveOwnerDownloadTarget,
  sweepStaleDevicePresence,
  sweepStaleQueueClaims,
  writeFirestoreUpload,
  writeFirestoreQueueItem,
  upsertFirestoreDevice
} from "../src/index.js";

function makeDevice(overrides = {}) {
  return {
    deviceId: "device-1",
    ownerUid: "acct-1",
    platform: "mac",
    label: "Front Desk Mac",
    agentVersion: "0.0.1",
    status: "online",
    preferredPromptMode: "guided",
    currentQueueItemId: null,
    currentSessionId: null,
    online: true,
    lastHeartbeatAt: "2026-03-17T00:00:00.000Z",
    createdAt: "2026-03-17T00:00:00.000Z",
    updatedAt: "2026-03-17T00:00:00.000Z",
    ...overrides
  };
}

function makeQueueItem(overrides = {}) {
  return {
    queueItemId: "queue-1",
    ownerUid: "acct-1",
    requesterUid: "acct-1",
    deviceId: "device-1",
    sessionId: null,
    status: "queued",
    priority: 2,
    summary: "Help reconnect the host.",
    errorCode: null,
    errorMessage: null,
    createdAt: "2026-03-17T00:00:01.000Z",
    updatedAt: "2026-03-17T00:00:01.000Z",
    claimedAt: null,
    closedAt: null,
    claimLeaseUntil: null,
    ...overrides
  };
}

function makeSession(overrides = {}) {
  return {
    sessionId: "session-1",
    ownerUid: "acct-1",
    queueItemId: "queue-1",
    deviceId: "device-1",
    status: "active",
    mode: "prompt",
    title: "Reconnect help",
    previewMessage: "DeskPilot is helping with the next step.",
    errorCode: null,
    errorMessage: null,
    startedAt: "2026-03-17T00:00:02.000Z",
    endedAt: null,
    lastSignalAt: "2026-03-17T00:00:02.000Z",
    updatedAt: "2026-03-17T00:00:02.000Z",
    ...overrides
  };
}

function makeUpload(overrides = {}) {
  return {
    uploadId: "upload-1",
    ownerUid: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1",
    queueItemId: "queue-1",
    uploadKind: "artifact",
    displayName: "screen.png",
    path: "accounts/acct-1/artifacts/session-1/screen.png",
    contentType: "image/png",
    sizeBytes: 4096,
    status: "available",
    errorCode: null,
    errorMessage: null,
    createdAt: "2026-03-17T00:00:03.000Z",
    updatedAt: "2026-03-17T00:00:03.000Z",
    ...overrides
  };
}

test("initial sync loads account data into the local cache", () => {
  const engine = createSyncEngine({ accountId: "acct-1" });

  const snapshot = engine.applyRemoteSnapshot({
    devices: [makeDevice()],
    queueItems: [makeQueueItem()],
    sessions: [makeSession()],
    uploads: [makeUpload()]
  });

  assert.equal(snapshot.devices.length, 1);
  assert.equal(snapshot.queueItems.length, 1);
  assert.equal(snapshot.sessions.length, 1);
  assert.equal(snapshot.uploads.length, 1);
  assert.equal(snapshot.syncStatus.kind, "success");
});

test("retry state stays plain-English and increments locally", () => {
  const engine = createSyncEngine({ accountId: "acct-1" });

  const snapshot = engine.noteRetry("DeskPilot is checking for newer account data.");

  assert.equal(snapshot.retryCount, 1);
  assert.equal(snapshot.syncStatus.kind, "info");
  assert.match(snapshot.syncStatus.message, /checking for newer account data/i);
});

test("stale remote records do not overwrite newer local cache entries", () => {
  const engine = createSyncEngine({ accountId: "acct-1" });

  engine.upsertLocalDevice(
    makeDevice({
      label: "Newer Device Name",
      updatedAt: "2026-03-17T00:00:05.000Z"
    })
  );

  const snapshot = engine.applyRemoteSnapshot({
    devices: [
      makeDevice({
        label: "Older Device Name",
        updatedAt: "2026-03-17T00:00:01.000Z"
      })
    ]
  });

  assert.equal(snapshot.devices[0].label, "Newer Device Name");
});

test("prompt-response envelopes can update visible sync status", () => {
  const engine = createSyncEngine({ accountId: "acct-1" });

  engine.applyProtocolEnvelope({
    version: "1",
    kind: "prompt_response",
    messageId: "msg-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1",
    createdAt: "2026-03-17T00:00:03.000Z",
    payload: {
      responseText: "Ready",
      result: {
        kind: "success",
        title: "Ready to help",
        message: "DeskPilot has an answer prepared.",
        nextStep: "Open the session view.",
        details: []
      }
    }
  });

  const snapshot = engine.getSnapshot();
  assert.equal(snapshot.lastProtocolMessageId, "msg-1");
  assert.equal(snapshot.syncStatus.title, "Ready to help");
});

test("firestore account snapshots map persisted records into the existing sync shape", async () => {
  const snapshot = await readFirestoreAccountSnapshot({
    accountId: "acct-1",
    loaders: {
      async loadUser() {
        return {
          ownerUid: "acct-1",
          email: "owner@example.com",
          displayName: "Owner",
          createdAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:05.000Z"
        };
      },
      async loadAccount() {
        return {
          ownerUid: "acct-1",
          label: "Owner account",
          plan: "starter",
          createdAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:05.000Z"
        };
      },
      async loadDevices() {
        return [makeDevice()];
      },
      async loadQueueItems() {
        return [makeQueueItem()];
      },
      async loadSessions() {
        return [makeSession()];
      },
      async loadUploads() {
        return [makeUpload()];
      },
      subscribe() {
        return () => {};
      }
    }
  });

  assert.equal(snapshot.account?.accountId, "acct-1");
  assert.equal(snapshot.account?.deviceCount, 1);
  assert.equal(snapshot.account?.queueDepth, 1);
  assert.equal(snapshot.account?.activeSessionCount, 1);
  assert.equal(snapshot.devices[0].deviceId, "device-1");
  assert.equal(snapshot.uploads[0].uploadId, "upload-1");
});

test("firestore account snapshots normalize Firestore timestamp objects before building the account summary", async () => {
  const snapshot = await readFirestoreAccountSnapshot({
    accountId: "acct-1",
    loaders: {
      async loadUser() {
        return {
          ownerUid: "acct-1",
          email: "owner@example.com",
          displayName: "Owner",
          createdAt: {
            toDate() {
              return new Date("2026-03-17T00:00:00.000Z");
            }
          },
          updatedAt: {
            _seconds: 1773705605,
            _nanoseconds: 0
          }
        };
      },
      async loadAccount() {
        return {
          ownerUid: "acct-1",
          label: "Owner account",
          plan: "starter",
          createdAt: "2026-03-17T00:00:01.000Z",
          updatedAt: "2026-03-17T00:00:06.000Z"
        };
      },
      async loadSettings() {
        return {
          ownerUid: "acct-1",
          defaultPromptMode: "guided",
          promptTone: "plain_english",
          permissionsNoticeAccepted: true,
          createdAt: {
            seconds: 1773705602,
            nanoseconds: 0
          },
          updatedAt: "2026-03-17T00:00:07.000Z"
        };
      },
      async loadDevices() {
        return [];
      },
      async loadQueueItems() {
        return [];
      },
      async loadSessions() {
        return [];
      },
      async loadUploads() {
        return [];
      },
      subscribe() {
        return () => {};
      }
    }
  });

  assert.equal(snapshot.account?.createdAt, "2026-03-17T00:00:00.000Z");
  assert.equal(snapshot.account?.updatedAt, "2026-03-17T00:00:07.000Z");
  assert.equal(snapshot.account?.settings?.createdAt, "2026-03-17T00:00:02.000Z");
});

test("firestore account sync can load persisted data into the local engine snapshot", async () => {
  const sync = createFirestoreAccountSync({
    accountId: "acct-1",
    loaders: {
      async loadUser() {
        return {
          ownerUid: "acct-1",
          email: "owner@example.com",
          displayName: "Owner",
          createdAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:05.000Z"
        };
      },
      async loadAccount() {
        return {
          ownerUid: "acct-1",
          label: "Owner account",
          plan: "starter",
          createdAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:05.000Z"
        };
      },
      async loadDevices() {
        return [makeDevice()];
      },
      async loadQueueItems() {
        return [makeQueueItem()];
      },
      async loadSessions() {
        return [makeSession()];
      },
      async loadUploads() {
        return [makeUpload()];
      },
      subscribe() {
        return () => {};
      }
    },
    syncEngine: createSyncEngine({ accountId: "acct-1" }),
    now: () => "2026-03-17T00:00:06.000Z"
  });

  const snapshot = await sync.syncOnce();

  assert.equal(snapshot.account?.label, "Owner account");
  assert.equal(snapshot.devices.length, 1);
  assert.equal(snapshot.queueItems.length, 1);
  assert.equal(snapshot.sessions.length, 1);
  assert.equal(snapshot.uploads.length, 1);
  assert.equal(snapshot.syncStatus.kind, "success");
});

test("firestore account sync notifies subscribers when fresh device data arrives", async () => {
  const notifications = [];
  const sync = createFirestoreAccountSync({
    accountId: "acct-1",
    loaders: {
      async loadUser() {
        return {
          ownerUid: "acct-1",
          email: "owner@example.com",
          displayName: "Owner",
          createdAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:05.000Z"
        };
      },
      async loadAccount() {
        return {
          ownerUid: "acct-1",
          label: "Owner account",
          plan: "starter",
          createdAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:05.000Z"
        };
      },
      async loadDevices() {
        return [makeDevice()];
      },
      async loadQueueItems() {
        return [];
      },
      async loadSessions() {
        return [];
      },
      async loadUploads() {
        return [];
      },
      subscribe() {
        return () => {};
      }
    }
  });

  const unsubscribe = sync.subscribe((snapshot) => {
    notifications.push(snapshot.devices.length);
  });

  await sync.syncOnce();
  unsubscribe();

  assert.deepEqual(notifications, [0, 1]);
});

test("browser account bootstrap writes owner-safe user, account, and settings records", async () => {
  const writes = {
    user: null,
    account: null,
    settings: null
  };

  const bootstrap = await ensureFirestoreAccountBootstrap({
    accountId: "acct-1",
    user: {
      email: "owner@example.com",
      displayName: "",
      photoURL: "https://example.com/avatar.png"
    },
    writeUser: async (record) => {
      writes.user = record;
    },
    writeAccount: async (record) => {
      writes.account = record;
    },
    writeSettings: async (record) => {
      writes.settings = record;
    },
    now: () => "2026-03-17T09:00:00.000Z"
  });

  assert.equal(bootstrap.userRecord.ownerUid, "acct-1");
  assert.equal(bootstrap.userRecord.displayName, "Owner");
  assert.equal(bootstrap.accountRecord.label, "Owner");
  assert.equal(bootstrap.settingsRecord.defaultPromptMode, "guided");
  assert.equal(writes.user?.photoUrl, "https://example.com/avatar.png");
  assert.equal(writes.account?.plan, "starter");
  assert.equal(writes.settings?.permissionsNoticeAccepted, true);
});

test("owner-safe artifact resolution keeps saved file downloads inside the signed-in account", () => {
  const resolved = resolveOwnerDownloadTarget({
    accountId: "acct-1",
    upload: makeUpload()
  });

  assert.equal(resolved.uploadId, "upload-1");
  assert.equal(resolved.path, "accounts/acct-1/artifacts/session-1/screen.png");
  assert.equal(resolved.uploadKind, "artifact");

  assert.throws(
    () => resolveOwnerDownloadTarget({
      accountId: "acct-2",
      upload: makeUpload()
    }),
    /different account/i
  );

  assert.throws(
    () => resolveOwnerDownloadTarget({
      accountId: "acct-1",
      upload: makeUpload({
        path: "accounts/acct-1/uploads/device-1/screen.png"
      })
    }),
    /session path/i
  );
});

test("firestore account sync failures still map to plain-English retry guidance", async () => {
  const sync = createFirestoreAccountSync({
    accountId: "acct-1",
    loaders: {
      async loadUser() {
        throw Object.assign(new Error("permission-denied"), {
          code: "permission-denied"
        });
      },
      async loadAccount() {
        return null;
      },
      async loadDevices() {
        return [];
      },
      async loadQueueItems() {
        return [];
      },
      async loadSessions() {
        return [];
      },
      async loadUploads() {
        return [];
      },
      subscribe() {
        return () => {};
      }
    }
  });

  const snapshot = await sync.syncOnce();

  assert.deepEqual(snapshot.syncStatus, mapSyncFailure("permission-denied"));
});

test("firestore device upserts stay owner-scoped and pass the device record to the writer", async () => {
  const writes = [];
  const device = makeDevice({
    deviceId: "mac-host-1"
  });

  const persisted = await upsertFirestoreDevice({
    accountId: "acct-1",
    device,
    writeDevice: async (nextDevice) => {
      writes.push(nextDevice);
    }
  });

  assert.equal(writes.length, 1);
  assert.equal(writes[0].deviceId, "mac-host-1");
  assert.equal(persisted.deviceId, "mac-host-1");
});

test("firestore device upserts reject cross-account writes before they reach Firestore", async () => {
  await assert.rejects(
    upsertFirestoreDevice({
      accountId: "acct-2",
      device: makeDevice({
        ownerUid: "acct-1"
      }),
      writeDevice: async () => {}
    }),
    /different account/i
  );
});

test("prompt requests persist as queue items plus queued device commands", async () => {
  const queueWrites = [];
  const commandWrites = [];

  const persisted = await queuePromptRequest({
    request: {
      version: "1",
      kind: "prompt_request",
      messageId: "prompt-1",
      accountId: "acct-1",
      deviceId: "device-1",
      sessionId: null,
      createdAt: "2026-03-17T00:00:03.000Z",
      payload: {
        mode: "guided",
        prompt: "Please help reconnect the front desk Mac to the office network.",
        queueItemId: null
      }
    },
    writeQueueItem: async (queueItem) => {
      queueWrites.push(queueItem);
    },
    writeCommand: async (command) => {
      commandWrites.push(command);
    }
  });

  assert.equal(persisted.queueItemId, "prompt-1");
  assert.equal(persisted.commandId, "prompt-1-command");
  assert.equal(queueWrites[0].status, "queued");
  assert.equal(queueWrites[0].summary, "Please help reconnect the front desk Mac to the office network.");
  assert.equal(commandWrites[0].commandType, "run_prompt");
  assert.equal(commandWrites[0].payload.queueItemId, "prompt-1");
});

test("queue claim helpers keep active leases blocked and can rebuild a stale claim", async () => {
  const busyQueueItem = makeQueueItem({
    queueItemId: "queue-busy",
    status: "claimed",
    claimedAt: "2026-03-17T00:00:01.000Z",
    claimLeaseUntil: "2026-03-17T00:10:01.000Z",
    updatedAt: "2026-03-17T00:00:01.000Z"
  });
  const staleQueueItem = makeQueueItem({
    queueItemId: "queue-stale",
    status: "claimed",
    claimedAt: "2026-03-17T00:00:01.000Z",
    claimLeaseUntil: "2026-03-17T00:05:01.000Z",
    updatedAt: "2026-03-17T00:05:01.000Z"
  });

  assert.equal(hasActiveQueueClaimLease(busyQueueItem, "2026-03-17T00:06:00.000Z"), true);
  assert.equal(isQueueItemClaimable(busyQueueItem, "2026-03-17T00:06:00.000Z"), false);
  assert.equal(isQueueItemClaimable(staleQueueItem, "2026-03-17T00:06:00.000Z"), true);

  const claimedQueueItem = createClaimedQueueItem({
    queueItem: staleQueueItem,
    claimedAt: "2026-03-17T00:06:00.000Z",
    leaseMinutes: 5
  });

  assert.equal(claimedQueueItem.status, "claimed");
  assert.equal(claimedQueueItem.claimedAt, "2026-03-17T00:06:00.000Z");
  assert.equal(claimedQueueItem.claimLeaseUntil, "2026-03-17T00:11:00.000Z");
});

test("transactional queue claims can reject a lost race and claim the next stale item", async () => {
  const queueMap = new Map([
    ["queue-race", makeQueueItem({
      queueItemId: "queue-race",
      status: "claimed",
      claimedAt: "2026-03-17T00:00:01.000Z",
      claimLeaseUntil: "2026-03-17T00:10:01.000Z",
      updatedAt: "2026-03-17T00:00:01.000Z"
    })],
    ["queue-ready", makeQueueItem({
      queueItemId: "queue-ready"
    })]
  ]);

  const lostRace = await claimFirestoreQueueItem({
    accountId: "acct-1",
    queueItemId: "queue-race",
    now: () => "2026-03-17T00:06:00.000Z",
    claimQueueItem: async ({ queueItemId, claimedAt, expectedStatuses, leaseMinutes }) => {
      const queueItem = queueMap.get(queueItemId);

      if (!queueItem || !isQueueItemClaimable(queueItem, claimedAt, expectedStatuses)) {
        return null;
      }

      return createClaimedQueueItem({
        queueItem,
        claimedAt,
        leaseMinutes
      });
    }
  });

  const claimedReadyQueueItem = await claimFirestoreQueueItem({
    accountId: "acct-1",
    queueItemId: "queue-ready",
    now: () => "2026-03-17T00:06:01.000Z",
    claimQueueItem: async ({ queueItemId, claimedAt, expectedStatuses, leaseMinutes }) => {
      const queueItem = queueMap.get(queueItemId);

      if (!queueItem || !isQueueItemClaimable(queueItem, claimedAt, expectedStatuses)) {
        return null;
      }

      const claimedQueueItem = createClaimedQueueItem({
        queueItem,
        claimedAt,
        leaseMinutes
      });
      queueMap.set(queueItemId, claimedQueueItem);
      return claimedQueueItem;
    }
  });

  assert.equal(lostRace, null);
  assert.equal(claimedReadyQueueItem.queueItemId, "queue-ready");
  assert.equal(claimedReadyQueueItem.claimLeaseUntil, "2026-03-17T00:16:01.000Z");
});

test("stale queue claim cleanup requeues stale claims and fails closed stale in-progress work", async () => {
  const writes = [];

  const result = await sweepStaleQueueClaims({
    accountId: "acct-1",
    staleAfterMs: 60 * 1000,
    now: () => "2026-03-17T00:12:00.000Z",
    loaders: {
      async loadUser() {
        return null;
      },
      async loadAccount() {
        return null;
      },
      async loadDevices() {
        return [];
      },
      async loadQueueItems() {
        return [
          makeQueueItem({
            queueItemId: "queue-claimed-stale",
            status: "claimed",
            claimedAt: "2026-03-17T00:00:00.000Z",
            claimLeaseUntil: "2026-03-17T00:01:00.000Z",
            updatedAt: "2026-03-17T00:01:00.000Z"
          }),
          makeQueueItem({
            queueItemId: "queue-progress-stale",
            status: "in_progress",
            summary: "DeskPilot is halfway through the prompt.",
            claimedAt: "2026-03-17T00:00:00.000Z",
            claimLeaseUntil: "2026-03-17T00:01:00.000Z",
            updatedAt: "2026-03-17T00:01:00.000Z"
          }),
          makeQueueItem({
            queueItemId: "queue-busy",
            status: "claimed",
            claimedAt: "2026-03-17T00:11:30.000Z",
            claimLeaseUntil: "2026-03-17T00:13:00.000Z",
            updatedAt: "2026-03-17T00:11:30.000Z"
          })
        ];
      },
      async loadSessions() {
        return [];
      },
      async loadUploads() {
        return [];
      },
      subscribe() {
        return () => {};
      }
    },
    writeQueueItem: async (queueItem) => {
      writes.push(queueItem);
    }
  });

  assert.equal(isStaleQueueClaim(writes[0], "2026-03-17T00:12:00.000Z"), false);
  assert.equal(result.repairedCount, 2);
  assert.equal(result.queueItems[0].status, "queued");
  assert.equal(result.queueItems[0].claimLeaseUntil, null);
  assert.equal(result.queueItems[1].status, "failed");
  assert.equal(result.queueItems[1].errorCode, "claim_stale");
  assert.match(result.queueItems[1].summary, /needs another try/i);
});

test("stale device cleanup downgrades old heartbeats without hiding recent hosts", async () => {
  const writes = [];

  const result = await sweepStaleDevicePresence({
    accountId: "acct-1",
    staleAfterMs: 60 * 1000,
    now: () => "2026-03-17T00:10:00.000Z",
    loaders: {
      async loadDevices() {
        return [
          makeDevice({
            deviceId: "device-stale",
            status: "online",
            online: true,
            lastHeartbeatAt: "2026-03-17T00:05:00.000Z",
            updatedAt: "2026-03-17T00:05:00.000Z"
          }),
          makeDevice({
            deviceId: "device-fresh",
            status: "online",
            online: true,
            lastHeartbeatAt: "2026-03-17T00:09:30.000Z",
            updatedAt: "2026-03-17T00:09:30.000Z"
          })
        ];
      }
    },
    writeDevice: async (device) => {
      writes.push(device);
    }
  });

  assert.equal(isStaleDevicePresence(writes[0], "2026-03-17T00:10:00.000Z"), false);
  assert.equal(result.cleanedCount, 1);
  assert.equal(result.devices[0].deviceId, "device-stale");
  assert.equal(result.devices[0].status, "needs_attention");
  assert.equal(result.devices[0].online, false);
});

test("prompt queue persistence rejects non-prompt envelopes", async () => {
  await assert.rejects(
    queuePromptRequest({
      request: {
        version: "1",
        kind: "command",
        messageId: "command-1",
        accountId: "acct-1",
        deviceId: "device-1",
        sessionId: null,
        createdAt: "2026-03-17T00:00:03.000Z",
        payload: {
          commandType: "refresh_device",
          summary: "Refresh",
          args: {}
        }
      },
      writeQueueItem: async () => {},
      writeCommand: async () => {}
    }),
    /prompt_request/i
  );
});

test("firestore queue helpers read queued work and persist queue updates and events", async () => {
  const queueItems = [
    makeQueueItem({
      queueItemId: "queue-low",
      priority: 1,
      createdAt: "2026-03-17T00:00:02.000Z",
      updatedAt: "2026-03-17T00:00:02.000Z"
    }),
    makeQueueItem({
      queueItemId: "queue-high",
      priority: 3,
      createdAt: "2026-03-17T00:00:01.000Z",
      updatedAt: "2026-03-17T00:00:01.000Z"
    })
  ];
  const loads = [];
  const writes = [];
  const events = [];

  const nextWork = await readFirestoreQueuedPromptItems({
    accountId: "acct-1",
    loaders: {
      async loadUser() {
        loads.push("user");
        return null;
      },
      async loadAccount() {
        loads.push("account");
        return null;
      },
      async loadDevices() {
        loads.push("devices");
        return [];
      },
      async loadQueueItems() {
        loads.push("queue");
        return queueItems;
      },
      async loadSessions() {
        loads.push("sessions");
        return [];
      },
      async loadUploads() {
        loads.push("uploads");
        return [];
      },
      subscribe() {
        return () => {};
      }
    }
  });

  const persistedQueueItem = await writeFirestoreQueueItem({
    accountId: "acct-1",
    queueItem: makeQueueItem({
      queueItemId: "queue-write",
      status: "claimed",
      claimedAt: "2026-03-17T00:00:03.000Z",
      claimLeaseUntil: "2026-03-17T00:05:03.000Z",
      updatedAt: "2026-03-17T00:00:03.000Z"
    }),
    writeQueueItem: async (queueItem) => {
      writes.push(queueItem);
    }
  });

  const persistedEvent = await appendFirestoreQueueItemEvent({
    accountId: "acct-1",
    queueItemId: "queue-write",
    event: {
      eventType: "progress",
      message: "DeskPilot is working on the queued prompt.",
      severity: "info",
      createdAt: "2026-03-17T00:00:04.000Z"
    },
    writeEvent: async (event) => {
      events.push(event);
    }
  });

  assert.equal(loads.includes("queue"), true);
  assert.equal(nextWork[0].queueItemId, "queue-high");
  assert.equal(persistedQueueItem.status, "claimed");
  assert.equal(writes[0].status, "claimed");
  assert.equal(persistedEvent.eventType, "progress");
  assert.equal(events[0].message, "DeskPilot is working on the queued prompt.");
});

test("upload metadata writes stay owner-scoped and persist the record", async () => {
  const writes = [];
  const upload = makeUpload();

  const persisted = await writeFirestoreUpload({
    accountId: "acct-1",
    upload,
    writeUpload: async (nextUpload) => {
      writes.push(nextUpload);
    }
  });

  assert.equal(writes.length, 1);
  assert.equal(writes[0].uploadId, "upload-1");
  assert.equal(persisted.path, "accounts/acct-1/artifacts/session-1/screen.png");
});

test("owner upload plans stay inside the owner-scoped device path", () => {
  const plan = createOwnerUploadPlan({
    accountId: "acct-1",
    deviceId: "device-1",
    fileName: "Screen Capture (Final).png",
    contentType: "image/png",
    sizeBytes: 2048,
    now: () => "2026-03-17T09:30:00.000Z"
  });

  assert.equal(plan.upload.uploadKind, "upload");
  assert.match(plan.path, /^accounts\/acct-1\/uploads\/device-1\//);
  assert.match(plan.path, /Screen-Capture--Final-.png$/);
});

test("upload metadata rejects paths outside the owner-scoped storage tree", async () => {
  await assert.rejects(
    writeFirestoreUpload({
      accountId: "acct-1",
      upload: makeUpload({
        path: "accounts/acct-2/artifacts/session-1/screen.png"
      }),
      writeUpload: async () => {}
    }),
    /outside the signed-in account/i
  );
});
