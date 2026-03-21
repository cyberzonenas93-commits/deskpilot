import assert from "node:assert/strict";
import test from "node:test";

import { createSignalingService } from "../../../services/signaling/src/index.js";
import { createSyncEngine } from "../../../packages/sync-engine/src/index.js";

import {
  createWebUserFacingError,
  createWebPromptRequestEnvelope,
  createWebPromptResponseEnvelope,
  renderAccountHomeFromFirestore,
  renderAccountHome,
  renderAuthShell,
  renderDeviceDetailFromFirestore,
  renderDeviceDetailShell,
  renderDevicesPageFromFirestore,
  renderDevicesPage,
  renderPermissionsNotice,
  renderPlainEnglishFeed,
  renderPlainEnglishFeedFromFirestore,
  renderPromptUi,
  renderPromptUiFromFirestore,
  renderPromptUiFromSyncSnapshot,
  renderRemoteControlFromFirestore,
  renderRemoteControlFromSyncEngine,
  renderRemoteControlScreen,
  renderRemoteSessionFromFirestore,
  renderRemoteSessionFromSyncEngine,
  renderRemoteSessionShell,
  renderSessionHistoryFromFirestore,
  renderUserFacingErrorPage,
  renderSessionHistory,
  refreshWebSessionSync,
  submitWebPrompt,
  startWebRemoteSession,
  startWebRemoteSessionWithSync
} from "../src/index.js";

test("signed-out shell explains the account boundary clearly", () => {
  const html = renderAuthShell({ state: "signed_out" });

  assert.match(html, /Sign in to open your DeskPilot space/);
  assert.match(html, /DeskPilot will show your devices, active sessions, and replies after sign-in/);
  assert.doesNotMatch(html, /Remote control/i);
});

test("loading shell keeps the account safe while auth is pending", () => {
  const html = renderAuthShell({ state: "loading" });

  assert.match(html, /Checking your account/);
  assert.match(html, /waiting for a safe account match/i);
  assert.doesNotMatch(html, /Remote control/i);
});

test("signed-in shell opens a clear account boundary", () => {
  const html = renderAuthShell({
    state: "signed_in",
    account: {
      displayName: "Avery",
      label: "Support desk",
      plan: "starter",
      deviceCount: 2,
      activeSessionCount: 1
    }
  });

  assert.match(html, /Welcome back, Avery/);
  assert.match(html, /2 devices and 1 active sessions are linked to this account/);
  assert.match(html, /Open account home/);
});

test("auth failures stay plain-English", () => {
  const html = renderAuthShell({
    state: "auth_error",
    errorMessage: "DeskPilot could not reach your sign-in session."
  });

  assert.match(html, /Sign-in needs another try/);
  assert.match(html, /DeskPilot could not reach your sign-in session/);
});

test("auth failures strip raw permission errors from the message", () => {
  const html = renderAuthShell({
    state: "auth_error",
    errorMessage: "permission-denied: auth rejected this session"
  });

  assert.match(html, /Sign-in is missing access/);
  assert.doesNotMatch(html, /permission-denied/i);
});

test("account home explains the empty state plainly", () => {
  const html = renderAccountHome({});

  assert.match(html, /No devices are linked yet/);
  assert.match(html, /Link your first device/);
});

test("account home shows high-level counts when data exists", () => {
  const html = renderAccountHome({
    account: {
      label: "Support desk",
      deviceCount: 2,
      activeSessionCount: 1,
      queueDepth: 3
    }
  });

  assert.match(html, /Linked devices/);
  assert.match(html, /2 devices are connected to this account/);
  assert.match(html, /3 items still need attention/);
});

test("devices page explains the empty state plainly", () => {
  const html = renderDevicesPage({
    syncSnapshot: {
      devices: [],
      syncStatus: {
        kind: "success",
        title: "Devices are in sync",
        message: "DeskPilot refreshed your device list.",
        nextStep: "Link a device or refresh this page in a moment."
      }
    }
  });

  assert.match(html, /No devices are ready yet/);
  assert.match(html, /Bring in your first device/);
});

test("devices page shows online and offline devices with simple status copy", () => {
  const html = renderDevicesPage({
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          platform: "mac",
          label: "Front Desk Mac",
          status: "online",
          lastHeartbeatAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:00.000Z"
        },
        {
          deviceId: "device-2",
          platform: "windows",
          label: "Back Office PC",
          status: "offline",
          lastHeartbeatAt: null,
          updatedAt: "2026-03-16T22:00:00.000Z"
        }
      ],
      syncStatus: {
        kind: "success",
        title: "Devices are in sync",
        message: "DeskPilot refreshed your device list.",
        nextStep: "Open a device when you want more detail."
      }
    }
  });

  assert.match(html, /Front Desk Mac/);
  assert.match(html, /Mac • ready now/);
  assert.match(html, /Back Office PC/);
  assert.match(html, /Windows • offline/);
});

test("devices page preserves an error sync tone", () => {
  const html = renderDevicesPage({
    syncSnapshot: {
      devices: [],
      syncStatus: {
        kind: "error",
        title: "Sync needs another try",
        message: "DeskPilot could not refresh the latest device state.",
        nextStep: "Retry in a moment."
      }
    }
  });

  assert.match(html, /Sync needs another try/);
  assert.match(html, /dp-card--error/);
});

test("device detail route shows the selected device shell", () => {
  const html = renderDeviceDetailShell({
    deviceId: "device-1",
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          platform: "mac",
          label: "Front Desk Mac",
          status: "online",
          lastHeartbeatAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Front Desk Mac/);
  assert.match(html, /Prompt this device/);
  assert.match(html, /Permissions/);
  assert.match(html, /Session/);
});

test("device detail route shows saved artifact state without exposing the raw storage path", () => {
  const html = renderDeviceDetailShell({
    deviceId: "device-1",
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          platform: "mac",
          label: "Front Desk Mac",
          status: "online",
          lastHeartbeatAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:00.000Z"
        }
      ],
      uploads: [
        {
          uploadId: "upload-1",
          deviceId: "device-1",
          sessionId: "session-1",
          uploadKind: "artifact",
          displayName: "after-fix.png",
          path: "accounts/acct-1/artifacts/session-1/after-fix.png",
          status: "available",
          updatedAt: "2026-03-17T00:05:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /after-fix\.png/);
  assert.match(html, /Artifact • ready to open • Linked session session-1/);
  assert.doesNotMatch(html, /accounts\/acct-1\/artifacts/i);
});

test("device detail route handles a missing device id", () => {
  const html = renderDeviceDetailShell({
    syncSnapshot: {
      devices: []
    }
  });

  assert.match(html, /Choose a device first/);
  assert.match(html, /No device is selected yet/);
});

test("device detail route handles a stale device id", () => {
  const html = renderDeviceDetailShell({
    deviceId: "device-stale",
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          platform: "mac",
          label: "Front Desk Mac",
          status: "online",
          lastHeartbeatAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:00:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /This device is no longer in your list/);
  assert.match(html, /device-stale/);
});

test("prompt request envelopes generate unique ids by default", () => {
  const first = createWebPromptRequestEnvelope({
    accountId: "acct-1",
    deviceId: "device-1",
    prompt: "First prompt"
  });
  const second = createWebPromptRequestEnvelope({
    accountId: "acct-1",
    deviceId: "device-1",
    prompt: "Second prompt"
  });

  assert.notEqual(first.messageId, second.messageId);
});

test("account home can load real synced account data", async () => {
  const html = await renderAccountHomeFromFirestore({
    accountId: "acct-1",
    sync: {
      async syncOnce() {
        return {
          account: {
            label: "Support desk",
            deviceCount: 2,
            activeSessionCount: 1,
            queueDepth: 3
          },
          devices: [],
          queueItems: [],
          sessions: [],
          syncStatus: {
            kind: "success",
            title: "Account sync is up to date",
            message: "DeskPilot refreshed the account.",
            nextStep: "Open devices."
          }
        };
      }
    }
  });

  assert.match(html, /Support desk/);
  assert.match(html, /2 devices are connected to this account/);
});

test("devices page can load the persisted empty state through live sync", async () => {
  const html = await renderDevicesPageFromFirestore({
    accountId: "acct-1",
    sync: {
      async syncOnce() {
        return {
          account: {
            label: "Support desk",
            deviceCount: 0,
            activeSessionCount: 0,
            queueDepth: 0
          },
          devices: [],
          queueItems: [],
          sessions: [],
          syncStatus: {
            kind: "success",
            title: "Devices are in sync",
            message: "DeskPilot refreshed the latest device list.",
            nextStep: "Link a device."
          }
        };
      }
    }
  });

  assert.match(html, /No devices are ready yet/);
  assert.match(html, /Bring in your first device/);
});

test("device detail from firestore shows sync failures plainly when no data can load", async () => {
  const html = await renderDeviceDetailFromFirestore({
    accountId: "acct-1",
    deviceId: "device-1",
    sync: {
      async syncOnce() {
        return {
          account: null,
          devices: [],
          queueItems: [],
          sessions: [],
          syncStatus: {
            kind: "warning",
            title: "Connection was lost",
            message: "DeskPilot could not reach the latest account data.",
            nextStep: "Keep this device online while DeskPilot retries."
          }
        };
      }
    }
  });

  assert.match(html, /Connection was lost/);
  assert.match(html, /latest account data/);
});

test("prompt flow renders the compose state for phone-sized layouts", () => {
  const html = renderPromptUi({
    state: "compose",
    permissionChecks: {
      screen: true,
      input: true
    },
    requestEnvelope: createWebPromptRequestEnvelope({
      accountId: "acct-1",
      deviceId: "device-1",
      prompt: "Help me reconnect the host."
    })
  });

  assert.match(html, /Ask for the next step/);
  assert.match(html, /Send prompt/);
  assert.match(html, /Guided help keeps the reply simple/);
  assert.match(html, /Full access is on by default for the owner/);
});

test("prompt flow renders the submitting state", () => {
  const html = renderPromptUi({
    state: "submitting",
    requestEnvelope: createWebPromptRequestEnvelope({
      accountId: "acct-1",
      deviceId: "device-1",
      prompt: "Help me reconnect the host."
    })
  });

  assert.match(html, /Sending your prompt/);
  assert.match(html, /Prompt is on the way/);
});

test("prompt flow renders the result state from protocol envelopes", () => {
  const requestEnvelope = createWebPromptRequestEnvelope({
    accountId: "acct-1",
    deviceId: "device-1",
    prompt: "Help me reconnect the host."
  });
  const responseEnvelope = createWebPromptResponseEnvelope({
    accountId: "acct-1",
    deviceId: "device-1",
    responseText: "Start by confirming the host is signed in.",
    result: {
      kind: "success",
      title: "Start with sign-in",
      message: "Ask the other device to confirm it is still signed in.",
      nextStep: "If that looks right, refresh the device list.",
      details: []
    }
  });

  const html = renderPromptUi({
    state: "result",
    requestEnvelope,
    permissionChecks: {
      screen: true,
      input: true
    },
    responseEnvelope
  });

  assert.match(html, /Reply ready/);
  assert.match(html, /Start with sign-in/);
  assert.match(html, /Start by confirming the host is signed in/);
});

test("web prompt submission persists queue work instead of staying local-only", async () => {
  const submitted = await submitWebPrompt({
    requestEnvelope: createWebPromptRequestEnvelope({
      accountId: "acct-1",
      deviceId: "mac-host-1",
      prompt: "Help me reconnect the host."
    }),
    persistPromptRequest: async ({ request }) => ({
      queueItemId: "queue-1",
      commandId: "command-1",
      queueItem: {
        queueItemId: "queue-1",
        status: "queued",
        summary: request.payload.prompt
      },
      command: {
        commandId: "command-1",
        commandType: "run_prompt",
        status: "queued"
      }
    })
  });

  const submittedRequest = submitted.requestEnvelope;

  assert.equal(submitted.queueItemId, "queue-1");
  assert.equal(submitted.commandId, "command-1");
  assert.equal(submittedRequest.payload.queueItemId, "queue-1");
});

test("prompt UI can render persisted queue progress from the sync snapshot", () => {
  const requestEnvelope = createWebPromptRequestEnvelope({
    accountId: "acct-1",
    deviceId: "mac-host-1",
    prompt: "Help me reconnect the host.",
    queueItemId: "queue-1"
  });

  const html = renderPromptUiFromSyncSnapshot({
    requestEnvelope,
    syncSnapshot: {
      queueItems: [
        {
          queueItemId: "queue-1",
          deviceId: "mac-host-1",
          status: "in_progress",
          summary: "DeskPilot is checking the current network and sign-in state.",
          createdAt: "2026-03-17T00:00:00.000Z",
          updatedAt: "2026-03-17T00:02:00.000Z"
        }
      ]
    },
    permissionChecks: {
      screen: true,
      input: true
    }
  });

  assert.match(html, /Working on your request/);
  assert.match(html, /Help is in progress/);
  assert.match(html, /checking the current network and sign-in state/i);
});

test("prompt UI can load a persisted plain-English reply from firestore-backed sync", async () => {
  const requestEnvelope = createWebPromptRequestEnvelope({
    accountId: "acct-1",
    deviceId: "mac-host-1",
    prompt: "Help me reconnect the host.",
    queueItemId: "queue-1"
  });

  const html = await renderPromptUiFromFirestore({
    accountId: "acct-1",
    requestEnvelope,
    sync: {
      async syncOnce() {
        return {
          account: {
            label: "Support desk"
          },
          devices: [],
          queueItems: [
            {
              queueItemId: "queue-1",
              deviceId: "mac-host-1",
              status: "completed",
              summary: "Start by confirming the Mac is still signed in to the same DeskPilot account.",
              createdAt: "2026-03-17T00:00:00.000Z",
              updatedAt: "2026-03-17T00:03:00.000Z",
              closedAt: "2026-03-17T00:03:00.000Z"
            }
          ],
          sessions: [],
          syncStatus: {
            kind: "success",
            title: "Account sync is up to date",
            message: "DeskPilot refreshed the account.",
            nextStep: "Open devices."
          }
        };
      }
    }
  });

  assert.match(html, /Reply ready/);
  assert.match(html, /Your reply is ready/);
  assert.match(html, /Start by confirming the Mac is still signed in/i);
});

test("plain-English feed can load persisted queue results from firestore-backed sync", async () => {
  const html = await renderPlainEnglishFeedFromFirestore({
    accountId: "acct-1",
    sync: {
      async syncOnce() {
        return {
          account: {
            label: "Support desk"
          },
          devices: [],
          queueItems: [
            {
              queueItemId: "queue-1",
              deviceId: "mac-host-1",
              status: "completed",
              summary: "DeskPilot finished the reconnect check and found the Mac needs a fresh sign-in.",
              createdAt: "2026-03-17T00:00:00.000Z",
              updatedAt: "2026-03-17T00:04:00.000Z",
              closedAt: "2026-03-17T00:04:00.000Z"
            }
          ],
          sessions: [],
          syncStatus: {
            kind: "success",
            title: "Account sync is up to date",
            message: "DeskPilot refreshed the account.",
            nextStep: "Open devices."
          }
        };
      }
    }
  });

  assert.match(html, /Activity feed/);
  assert.match(html, /Help request is complete/);
  assert.match(html, /needs a fresh sign-in/i);
});

test("permissions notice explains full access clearly", () => {
  const html = renderPermissionsNotice({
    platform: "mac",
    checks: {
      screen: true,
      input: true
    }
  });

  assert.match(html, /Full control is on for this device/);
  assert.match(html, /Full access is on by default for the owner/);
});

test("permissions notice explains partial access clearly", () => {
  const html = renderPermissionsNotice({
    platform: "mac",
    checks: {
      screen: true,
      input: true,
      file_browser: false
    }
  });

  assert.match(html, /Full control is on, with a few limits/);
  assert.match(html, /Full access is on by default for the owner/);
});

test("permissions notice explains blocked access clearly", () => {
  const html = renderPermissionsNotice({
    platform: "mac",
    checks: {
      screen: false
    }
  });

  assert.match(html, /still needs permission/);
  assert.match(html, /Open the device permissions screen/);
});

test("remote session shell renders a created session", async () => {
  const joinResult = await startWebRemoteSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1"
  });

  const html = renderRemoteSessionShell({
    joinResult,
    devicePlatform: "mac",
    permissionChecks: {
      screen: true,
      input: true
    }
  });

  assert.match(html, /Live session/);
  assert.match(html, /Session join is ready/);
  assert.match(html, /Remote control opens on its own screen/);
});

test("remote session shell renders reconnect state clearly", async () => {
  const joinResult = await startWebRemoteSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1"
  });

  const html = renderRemoteSessionShell({
    joinResult,
    sessionState: "reconnecting"
  });

  assert.match(html, /Trying to reconnect this session/);
  assert.match(html, /Stay on this screen while the session comes back/);
});

test("remote session shell renders rejected join state clearly", async () => {
  const joinResult = await startWebRemoteSession({
    authenticatedAccountId: null,
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1"
  });

  const html = renderRemoteSessionShell({
    joinResult
  });

  assert.match(html, /Session join was rejected/);
  assert.match(html, /Sign-in is required/);
});

test("remote control screen stays separate from prompt UI", async () => {
  const joinResult = await startWebRemoteSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1"
  });

  const html = renderRemoteControlScreen({
    joinResult,
    devicePlatform: "mac",
    permissionChecks: {
      screen: true,
      input: true
    }
  });

  assert.match(html, /Remote control/);
  assert.match(html, /Prompting stays on a different screen/);
  assert.doesNotMatch(html, /Send prompt/);
});

test("remote control screen renders reconnecting state without logs", async () => {
  const joinResult = await startWebRemoteSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1"
  });

  const html = renderRemoteControlScreen({
    joinResult,
    controlState: "reconnecting"
  });

  assert.match(html, /Control screen is reconnecting/);
  assert.match(html, /Keep this screen open while the control connection returns/);
});

test("remote control screen renders view-only quality and capability state clearly", async () => {
  const joinResult = await startWebRemoteSession({
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "device-1",
    sessionId: "session-1"
  });

  const html = renderRemoteControlScreen({
    joinResult,
    controlState: "view_only",
    captureState: "permission_blocked",
    qualityLabel: "limited"
  });

  assert.match(html, /Control screen is view only|Control still needs permission/);
  assert.match(html, /This host is sharing the screen, but control is staying view-only/);
  assert.match(html, /DeskPilot still needs screen capture permission before live viewing can continue/);
  assert.match(html, /This session is still usable, but one part of the live view or control path is limited/);
});

test("session history explains the empty state plainly", () => {
  const html = renderSessionHistory({
    syncSnapshot: {
      devices: [],
      sessions: []
    }
  });

  assert.match(html, /No help sessions yet/);
  assert.match(html, /Start the first help session/);
});

test("session history shows active sessions in a simple list", () => {
  const html = renderSessionHistory({
    syncSnapshot: {
      devices: [],
      sessions: [
        {
          sessionId: "session-1",
          deviceId: "device-1",
          status: "active",
          mode: "remote_control",
          captureState: "live",
          controlState: "control_ready",
          qualityLabel: "balanced",
          title: "Front Desk Mac help",
          previewMessage: "The connection is steady and ready for the next step.",
          startedAt: "2026-03-17T01:00:00.000Z",
          endedAt: null,
          lastSignalAt: "2026-03-17T01:05:00.000Z",
          updatedAt: "2026-03-17T01:05:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Session history/);
  assert.match(html, /Front Desk Mac help/);
  assert.match(html, /Live now/);
  assert.match(html, /Live view and control are both ready/);
  assert.match(html, /started 2026-03-17T01:00:00.000Z/);
  assert.match(html, /Open the live session when you are ready/);
});

test("session history keeps completed sessions readable", () => {
  const html = renderSessionHistory({
    syncSnapshot: {
      devices: [],
      sessions: [
        {
          sessionId: "session-2",
          deviceId: "device-2",
          status: "completed",
          mode: "prompt",
          title: "Back Office PC follow-up",
          previewMessage: "The owner confirmed the fix and closed the session.",
          startedAt: "2026-03-16T22:00:00.000Z",
          endedAt: "2026-03-16T22:15:00.000Z",
          lastSignalAt: "2026-03-16T22:15:00.000Z",
          updatedAt: "2026-03-16T22:15:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Completed/);
  assert.match(html, /finished 2026-03-16T22:15:00.000Z/);
  assert.match(html, /Review the outcome or start a new session if you still need help/);
});

test("session history keeps failed sessions plain-English", () => {
  const html = renderSessionHistory({
    syncSnapshot: {
      devices: [],
      sessions: [
        {
          sessionId: "session-3",
          deviceId: "device-3",
          status: "failed",
          mode: "hybrid",
          title: "Warehouse PC reconnect",
          previewMessage: "The host stopped responding before control could begin.",
          startedAt: "2026-03-16T23:00:00.000Z",
          endedAt: "2026-03-16T23:04:00.000Z",
          lastSignalAt: "2026-03-16T23:04:00.000Z",
          updatedAt: "2026-03-16T23:04:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Some sessions need another try/);
  assert.match(html, /Needs another try/);
  assert.match(html, /Try again from the device page or send a fresh prompt/);
});

test("session history can load persisted session and artifact records from firestore-backed sync", async () => {
  const html = await renderSessionHistoryFromFirestore({
    accountId: "acct-1",
    sync: {
      async syncOnce() {
        return {
          account: {
            label: "Support desk"
          },
          devices: [],
          queueItems: [],
          sessions: [
            {
              sessionId: "session-history-1",
              deviceId: "mac-device-1",
              status: "completed",
              mode: "remote_control",
              title: "Front Desk Mac help",
              previewMessage: "The owner confirmed the fix and closed the session.",
              startedAt: "2026-03-17T01:00:00.000Z",
              endedAt: "2026-03-17T01:10:00.000Z",
              lastSignalAt: "2026-03-17T01:10:00.000Z",
              updatedAt: "2026-03-17T01:10:00.000Z"
            }
          ],
          uploads: [
            {
              uploadId: "upload-history-1",
              ownerUid: "acct-1",
              deviceId: "mac-device-1",
              sessionId: "session-history-1",
              queueItemId: "queue-1",
              uploadKind: "artifact",
              displayName: "after-fix.png",
              path: "accounts/acct-1/artifacts/session-history-1/after-fix.png",
              contentType: "image/png",
              sizeBytes: 128,
              status: "available",
              errorCode: null,
              errorMessage: null,
              createdAt: "2026-03-17T01:09:00.000Z",
              updatedAt: "2026-03-17T01:10:00.000Z"
            }
          ],
          syncStatus: {
            kind: "success",
            title: "Account sync is up to date",
            message: "DeskPilot refreshed sessions and saved files.",
            nextStep: "Open the session you want to review."
          }
        };
      }
    }
  });

  assert.match(html, /Front Desk Mac help/);
  assert.match(html, /Saved file after-fix\.png is ready to open/);
  assert.doesNotMatch(html, /accounts\/acct-1\/artifacts/i);
});

test("remote session and control screens can load reconnecting persisted session state from firestore", async () => {
  const sync = {
    async syncOnce() {
      return {
        account: {
          label: "Support desk"
        },
        devices: [],
        queueItems: [],
        sessions: [
        {
          sessionId: "session-live-1",
          deviceId: "mac-device-1",
          status: "reconnecting",
          mode: "remote_control",
          captureState: "paused",
          controlState: "paused",
          qualityLabel: "recovering",
          title: "Front Desk reconnect",
          previewMessage: "DeskPilot is reconnecting this live session.",
          startedAt: "2026-03-17T02:00:00.000Z",
            endedAt: null,
            lastSignalAt: "2026-03-17T02:04:00.000Z",
            updatedAt: "2026-03-17T02:04:00.000Z"
          }
        ],
        uploads: [
          {
            uploadId: "upload-live-1",
            ownerUid: "acct-1",
            deviceId: "mac-device-1",
            sessionId: "session-live-1",
            queueItemId: "queue-2",
            uploadKind: "artifact",
            displayName: "session-note.txt",
            path: "accounts/acct-1/artifacts/session-live-1/session-note.txt",
            contentType: "text/plain",
            sizeBytes: 64,
            status: "uploading",
            errorCode: null,
            errorMessage: null,
            createdAt: "2026-03-17T02:03:00.000Z",
            updatedAt: "2026-03-17T02:04:00.000Z"
          }
        ],
        syncStatus: {
          kind: "success",
          title: "Account sync is up to date",
          message: "DeskPilot refreshed the live session.",
          nextStep: "Keep this page open."
        }
      };
    }
  };

  const sessionHtml = await renderRemoteSessionFromFirestore({
    accountId: "acct-1",
    sessionId: "session-live-1",
    sync
  });
  const controlHtml = await renderRemoteControlFromFirestore({
    accountId: "acct-1",
    sessionId: "session-live-1",
    sync
  });

  assert.match(sessionHtml, /Trying to reconnect this session/);
  assert.match(sessionHtml, /DeskPilot is reconnecting before full live control returns/);
  assert.match(sessionHtml, /Saved file session-note\.txt is still uploading/);
  assert.match(controlHtml, /Control screen is reconnecting/);
  assert.match(controlHtml, /Control is paused while the session reconnects/);
  assert.match(controlHtml, /Saved file session-note\.txt is still uploading/);
});

test("session sync refreshes the live session from the shared sync snapshot", async () => {
  const signalingService = createSignalingService();
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  const result = await startWebRemoteSessionWithSync({
    syncEngine,
    signalingService,
    authenticatedAccountId: "acct-1",
    accountId: "acct-1",
    deviceId: "mac-device-1",
    sessionId: "session-sync-1"
  });

  const html = renderRemoteSessionFromSyncEngine(syncEngine, {
    sessionId: "session-sync-1"
  });

  assert.equal(result.joinResult.ok, true);
  assert.equal(result.syncSnapshot.sessions.length, 1);
  assert.equal(result.syncSnapshot.sessions[0].status, "ready");
  assert.match(html, /Live session/);
  assert.match(html, /DeskPilot is preparing the live session connection/);
});

test("session sync keeps reconnecting state deterministic after refresh", () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const currentSnapshot = {
    account: null,
    devices: [],
    queueItems: [],
    sessions: [
      {
        sessionId: "session-sync-2",
        ownerUid: "acct-1",
        queueItemId: null,
        deviceId: "mac-device-2",
        status: "reconnecting",
        mode: "remote_control",
        title: "Front Desk reconnect",
        previewMessage: "DeskPilot is reconnecting this live session.",
        errorCode: null,
        errorMessage: null,
        startedAt: "2026-03-17T02:00:00.000Z",
        endedAt: null,
        lastSignalAt: "2026-03-17T02:02:00.000Z",
        updatedAt: "2026-03-17T02:02:00.000Z"
      }
    ],
    lastSyncedAt: "2026-03-17T02:02:00.000Z"
  };
  const signalingService = {
    getAccountSnapshot() {
      return currentSnapshot;
    }
  };

  refreshWebSessionSync({
    syncEngine,
    signalingService,
    accountId: "acct-1"
  });

  const html = renderRemoteSessionFromSyncEngine(syncEngine, {
    sessionId: "session-sync-2"
  });

  assert.match(html, /Trying to reconnect this session/);
  assert.match(html, /Keep this page open while the connection returns/);
});

test("remote control from sync engine renders terminal persisted session states plainly", () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });

  syncEngine.applyRemoteSnapshot({
    sessions: [
      {
        sessionId: "session-finished-1",
        ownerUid: "acct-1",
        queueItemId: null,
        deviceId: "mac-device-3",
        status: "completed",
        mode: "remote_control",
        title: "Front Desk complete",
        previewMessage: "DeskPilot finished the live session successfully.",
        errorCode: null,
        errorMessage: null,
        startedAt: "2026-03-17T03:00:00.000Z",
        endedAt: "2026-03-17T03:08:00.000Z",
        lastSignalAt: "2026-03-17T03:08:00.000Z",
        updatedAt: "2026-03-17T03:08:00.000Z"
      }
    ],
    receivedAt: "2026-03-17T03:08:00.000Z"
  });

  const html = renderRemoteControlFromSyncEngine(syncEngine, {
    sessionId: "session-finished-1"
  });

  assert.match(html, /Remote control is not ready/);
  assert.match(html, /The session is complete/);
});

test("session sync drops stale local sessions after a fresh remote snapshot", () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const signalingService = {
    getAccountSnapshot() {
      return {
        account: null,
        devices: [],
        queueItems: [],
        sessions: [],
        lastSyncedAt: "2026-03-17T03:00:00.000Z"
      };
    }
  };

  syncEngine.upsertLocalSession({
    sessionId: "session-stale",
    ownerUid: "acct-1",
    queueItemId: null,
    deviceId: "mac-device-3",
    status: "active",
    mode: "remote_control",
    title: "Stale session",
    previewMessage: "This local session should disappear after refresh.",
    errorCode: null,
    errorMessage: null,
    startedAt: "2026-03-17T02:30:00.000Z",
    endedAt: null,
    lastSignalAt: "2026-03-17T02:31:00.000Z",
    updatedAt: "2026-03-17T02:31:00.000Z"
  });

  const refreshed = refreshWebSessionSync({
    syncEngine,
    signalingService,
    accountId: "acct-1"
  });
  const html = renderRemoteSessionFromSyncEngine(syncEngine, {
    sessionId: "session-stale"
  });

  assert.equal(refreshed.sessions.length, 0);
  assert.match(html, /This session is no longer live/);
  assert.match(html, /live session has gone stale/);
});

test("plain-English feed shows success updates without raw system detail", () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const snapshot = syncEngine.applyRemoteSnapshot({
    devices: [],
    queueItems: [],
    sessions: [],
    receivedAt: "2026-03-17T04:00:00.000Z"
  });

  const html = renderPlainEnglishFeed({
    syncSnapshot: snapshot
  });

  assert.match(html, /Activity feed/);
  assert.match(html, /Account sync is up to date/);
  assert.match(html, /Short updates, not logs/);
  assert.doesNotMatch(html, /stack trace/i);
});

test("plain-English feed shows retry events in short English", () => {
  const syncEngine = createSyncEngine({ accountId: "acct-1" });
  const snapshot = syncEngine.noteRetry("DeskPilot is checking the account connection again.");

  const html = renderPlainEnglishFeed({
    syncSnapshot: snapshot
  });

  assert.match(html, /Trying account sync again/);
  assert.match(html, /checking the account connection again/i);
});

test("plain-English feed maps permission failures into clear user copy", () => {
  const html = renderPlainEnglishFeed({
    syncSnapshot: {
      devices: [],
      queueItems: [
        {
          queueItemId: "queue-1",
          deviceId: "mac-device-1",
          sessionId: null,
          status: "failed",
          summary: "The host could not continue.",
          errorCode: "screen_permission_missing",
          errorMessage: "Screen capture permission is missing.",
          createdAt: "2026-03-17T04:10:00.000Z",
          updatedAt: "2026-03-17T04:11:00.000Z",
          closedAt: "2026-03-17T04:11:00.000Z"
        }
      ],
      sessions: []
    }
  });

  assert.match(html, /Permission is still needed/);
  assert.match(html, /allow access, and try again/i);
});

test("plain-English feed maps connection loss into clear user copy", () => {
  const html = renderPlainEnglishFeed({
    syncSnapshot: {
      devices: [],
      queueItems: [],
      sessions: [
        {
          sessionId: "session-feed-1",
          deviceId: "mac-device-1",
          status: "reconnecting",
          mode: "remote_control",
          title: "Front Desk reconnect",
          previewMessage: "The live session is reconnecting.",
          errorCode: "signal_connection_lost",
          errorMessage: "The signaling connection dropped.",
          startedAt: "2026-03-17T04:20:00.000Z",
          endedAt: null,
          lastSignalAt: "2026-03-17T04:21:00.000Z",
          updatedAt: "2026-03-17T04:21:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Connection was lost/);
  assert.match(html, /Keep the device online, then try again when the connection returns/);
});

test("user-facing error copy maps connection loss without raw transport text", () => {
  const result = createWebUserFacingError({
    source: "signaling",
    error: new Error("ECONNRESET: socket hang up")
  });
  const html = renderUserFacingErrorPage({
    source: "signaling",
    error: new Error("ECONNRESET: socket hang up")
  });

  assert.match(result.title, /Connection was lost/);
  assert.doesNotMatch(result.message, /ECONNRESET/i);
  assert.match(html, /Connection was lost/);
});

test("user-facing error copy maps permission denied without raw firebase text", () => {
  const result = createWebUserFacingError({
    source: "auth",
    error: {
      code: "permission-denied",
      message: "permission-denied: auth rejected this session"
    }
  });

  assert.match(result.title, /missing access/i);
  assert.doesNotMatch(result.message, /permission-denied/i);
});

test("user-facing error copy maps missing index errors clearly", () => {
  const result = createWebUserFacingError({
    source: "sync",
    error: {
      code: "failed-precondition",
      message: "The query requires an index."
    }
  });

  assert.match(result.title, /database index/i);
  assert.match(result.nextStep, /index setup/i);
});

test("user-facing error copy maps retryable failures consistently", () => {
  const result = createWebUserFacingError({
    source: "sync",
    error: {
      code: "aborted",
      message: "Retry later."
    }
  });

  assert.match(result.title, /needs another try/i);
  assert.match(result.nextStep, /retry automatically/i);
});
