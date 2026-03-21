import {
  renderDisclosure,
  renderList,
  renderListRow,
  renderNoticeBanner,
  renderPageShell,
  renderPromptCard
} from "../../../packages/ui/src/index.js";
import { createEnvelope, parseEnvelope } from "../../../packages/protocol/src/index.js";
import { evaluatePermissions } from "../../../packages/permissions-engine/src/index.js";
import { createPlainEnglishResult } from "../../../packages/shared-types/src/index.js";
import {
  createFirestoreAccountSync,
  mapSyncFailure,
  queuePromptRequest
} from "../../../packages/sync-engine/src/index.js";
import { createSignalingService, mapSignalingFailure } from "../../../services/signaling/src/index.js";

export function renderAuthShell({
  state,
  account = null,
  errorMessage = "DeskPilot could not confirm your sign-in yet.",
  viewport = "mobile"
}) {
  switch (state) {
    case "signed_out":
      return renderPageShell({
        eyebrow: "DeskPilot",
        title: "Sign in to open your DeskPilot space",
        intro: "Keep prompts, replies, and device updates in one calm place.",
        viewport,
        sections: [
          renderNoticeBanner({
            kind: "success",
            eyebrow: "Account",
            title: "Your account keeps sessions and devices together",
            message: "Sign in once to keep help flows synced across your devices.",
            nextStep: "Use your DeskPilot account to continue."
          }),
          renderPromptCard({
            title: "Start with your account",
            prompt: "DeskPilot will show your devices, active sessions, and replies after sign-in.",
            primaryAction: "Sign in",
            secondaryAction: "See how it works"
          })
        ]
      });
    case "loading":
      return renderPageShell({
        eyebrow: "DeskPilot",
        title: "Checking your account",
        intro: "This should only take a moment.",
        viewport,
        sections: [
          renderNoticeBanner({
            kind: "success",
            eyebrow: "Account",
            title: "We are preparing your DeskPilot space",
            message: "Your devices and session updates will appear as soon as sign-in is confirmed.",
            nextStep: "Keep this page open while the account check finishes."
          }),
          renderList({
            rows: [
              renderListRow({
                label: "Account check in progress",
                supportingText: "DeskPilot is waiting for a safe account match before showing any devices.",
                badge: "loading"
              })
            ]
          })
        ]
      });
    case "signed_in":
      return renderPageShell({
        eyebrow: "DeskPilot",
        title: `Welcome back${account?.displayName ? `, ${account.displayName}` : ""}`,
        intro: "Your account is ready. Device and session views can load from here.",
        viewport,
        sections: [
          renderNoticeBanner({
            kind: "success",
            eyebrow: "Account",
            title: "Account ready",
            message: "DeskPilot confirmed your account and can now load synced devices and sessions.",
            nextStep: "Open your account home to continue."
          }),
          renderList({
            rows: [
              renderListRow({
                label: account?.label || "DeskPilot account",
                supportingText: `${account?.deviceCount ?? 0} devices and ${account?.activeSessionCount ?? 0} active sessions are linked to this account.`,
                badge: account?.plan || "starter"
              })
            ]
          }),
          renderPromptCard({
            title: "Continue to your account home",
            prompt: "The next screen will show synced devices, sessions, and prompt activity.",
            primaryAction: "Open account home"
          })
        ]
      });
    case "auth_error":
      const authError = mapAuthFailure(errorMessage);

      return renderPageShell({
        eyebrow: "DeskPilot",
        title: "Sign-in needs another try",
        intro: "DeskPilot could not confirm your account yet.",
        viewport,
        sections: [
          renderNoticeBanner({
            kind: "warning",
            eyebrow: "Account",
            title: authError.title,
            message: authError.message,
            nextStep: authError.nextStep
          }),
          renderPromptCard({
            title: "Try sign-in again",
            prompt: "DeskPilot will keep your devices private until your account is confirmed.",
            primaryAction: "Try again"
          })
        ]
      });
    default:
      throw new Error(`Unsupported auth shell state: ${state}`);
  }
}

export function createWebUserFacingError({
  source,
  error
}) {
  switch (source) {
    case "auth":
      return mapAuthFailure(error);
    case "sync":
      return mapSyncFailure(error);
    case "signaling":
      return createPlainEnglishResult({
        kind: "warning",
        ...mapSignalingFailure(error)
      });
    default:
      return createPlainEnglishResult({
        kind: "warning",
        title: "DeskPilot needs another try",
        message: "DeskPilot hit a problem and could not finish this step yet.",
        nextStep: "Retry the step in a moment."
      });
  }
}

export function renderUserFacingErrorPage({
  source,
  error,
  viewport = "mobile"
}) {
  const result = createWebUserFacingError({
    source,
    error
  });

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: result.title,
    intro: "DeskPilot translated the technical failure into a short next step.",
    viewport,
    sections: [
      renderNoticeBanner({
        kind: result.kind === "error" ? "error" : "warning",
        eyebrow: "DeskPilot update",
        title: result.title,
        message: result.message,
        nextStep: result.nextStep
      })
    ]
  });
}

export function renderAccountHome({
  account = null,
  viewport = "mobile"
}) {
  if (!account) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "Your DeskPilot space is ready to grow",
      intro: "Once you link a device, this home screen will show what needs attention first.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "success",
          eyebrow: "Account",
          title: "No devices are linked yet",
          message: "DeskPilot is ready for your first device, prompt, or support session.",
          nextStep: "Start by linking a device to this account."
        }),
        renderPromptCard({
          title: "Link your first device",
          prompt: "This will unlock device summaries, session history, and prompt replies in one place.",
          primaryAction: "Link device"
        })
      ]
    });
  }

  const rows = [
    renderListRow({
      label: "Linked devices",
      supportingText: `${account.deviceCount ?? 0} devices are connected to this account.`,
      badge: String(account.deviceCount ?? 0)
    }),
    renderListRow({
      label: "Active sessions",
      supportingText: `${account.activeSessionCount ?? 0} sessions are live or waiting for the next step.`,
      badge: String(account.activeSessionCount ?? 0)
    }),
    renderListRow({
      label: "Queue depth",
      supportingText: `${account.queueDepth ?? 0} items still need attention.`,
      badge: String(account.queueDepth ?? 0)
    })
  ];

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: account.label || "DeskPilot account",
    intro: "This home screen keeps device counts and session activity easy to scan.",
    viewport,
    sections: [
      renderNoticeBanner({
        kind: "success",
        eyebrow: "Account",
        title: "Account home is up to date",
        message: "DeskPilot can show your current device, session, and queue totals here.",
        nextStep: "Open the devices view when you want more detail."
      }),
      renderList({ rows }),
      renderPromptCard({
        title: "Keep moving",
        prompt: "Use this space to jump into devices, sessions, and future prompt activity without reading raw logs.",
        primaryAction: "Open devices"
      })
    ]
  });
}

export async function loadWebAccountSnapshot({
  accountId,
  firestore = null,
  sync = null
}) {
  const resolvedSync = sync || createFirestoreAccountSync({
    accountId,
    firestore
  });

  return resolvedSync.syncOnce();
}

export async function renderAccountHomeFromFirestore({
  accountId,
  firestore = null,
  sync = null,
  viewport = "mobile"
}) {
  try {
    const snapshot = await loadWebAccountSnapshot({
      accountId,
      firestore,
      sync
    });

    if (shouldRenderSyncFailurePage(snapshot)) {
      return renderSyncFailurePage({
        syncStatus: snapshot.syncStatus,
        viewport
      });
    }

    return renderAccountHome({
      account: snapshot.account,
      viewport
    });
  } catch (error) {
    return renderUserFacingErrorPage({
      source: "sync",
      error,
      viewport
    });
  }
}

export function renderDevicesPage({
  syncSnapshot,
  viewport = "mobile"
}) {
  const devices = syncSnapshot?.devices ?? [];
  const syncTone =
    syncSnapshot?.syncStatus?.kind === "error"
      ? "error"
      : syncSnapshot?.syncStatus?.kind === "warning"
        ? "warning"
        : "success";

  if (devices.length === 0) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "No devices are ready yet",
      intro: "Once a device links to this account, it will appear here with its current status.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: syncTone,
          eyebrow: "Devices",
          title: syncSnapshot?.syncStatus?.title || "Your device list is still empty",
          message: syncSnapshot?.syncStatus?.message || "DeskPilot is ready to show synced devices as soon as one checks in.",
          nextStep: syncSnapshot?.syncStatus?.nextStep || "Link a device or refresh this page in a moment."
        }),
        renderPromptCard({
          title: "Bring in your first device",
          prompt: "After a device signs in, DeskPilot will show status, platform, and recent activity here.",
          primaryAction: "Link device"
        })
      ]
    });
  }

  const rows = devices.map((device) =>
    renderListRow({
      label: device.label,
      supportingText: `${humanizePlatform(device.platform)} • ${humanizeStatus(device.status)} • ${lastActivityCopy(device)}`,
      badge: device.status,
      meta: device.deviceId
    })
  );

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: "Devices",
    intro: "This list stays tied to your account and shows the latest activity without raw sync noise.",
    viewport,
    sections: [
      renderNoticeBanner({
        kind: syncTone,
        eyebrow: "Devices",
        title: syncSnapshot?.syncStatus?.title || "Devices are in sync",
        message: syncSnapshot?.syncStatus?.message || "DeskPilot refreshed the latest account device state.",
        nextStep: syncSnapshot?.syncStatus?.nextStep || "Open a device when you want more detail."
      }),
      renderList({ rows })
    ]
  });
}

export function renderDevicesPageFromSyncEngine(syncEngine, options = {}) {
  return renderDevicesPage({
    syncSnapshot: syncEngine.getSnapshot(),
    viewport: options.viewport || "mobile"
  });
}

export async function renderDevicesPageFromFirestore({
  accountId,
  firestore = null,
  sync = null,
  viewport = "mobile"
}) {
  try {
    const snapshot = await loadWebAccountSnapshot({
      accountId,
      firestore,
      sync
    });

    if (shouldRenderSyncFailurePage(snapshot)) {
      return renderSyncFailurePage({
        syncStatus: snapshot.syncStatus,
        viewport
      });
    }

    return renderDevicesPage({
      syncSnapshot: snapshot,
      viewport
    });
  } catch (error) {
    return renderUserFacingErrorPage({
      source: "sync",
      error,
      viewport
    });
  }
}

export function renderDeviceDetailShell({
  deviceId = null,
  syncSnapshot,
  permissionChecks = {},
  viewport = "mobile"
}) {
  if (!deviceId) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "Choose a device first",
      intro: "DeskPilot can open prompt, permissions, and session controls after you pick a device.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "success",
          eyebrow: "Device",
          title: "No device is selected yet",
          message: "Start from the devices list so DeskPilot can keep this view tied to one device.",
          nextStep: "Open the devices view and choose a device."
        })
      ]
    });
  }

  const device = (syncSnapshot?.devices ?? []).find((entry) => entry.deviceId === deviceId);
  const deviceUploads = (syncSnapshot?.uploads ?? [])
    .filter((upload) => upload.deviceId === deviceId)
    .sort((left, right) => (right.updatedAt ?? "").localeCompare(left.updatedAt ?? ""));

  if (!device) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "This device is no longer in your list",
      intro: "The link may be stale, or the device may have signed out of this account.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "warning",
          eyebrow: "Device",
          title: "DeskPilot could not find that device",
          message: `We looked for ${deviceId}, but it is not in the current synced device list.`,
          nextStep: "Go back to the devices page and choose an available device."
        })
      ]
    });
  }

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: device.label,
    intro: `${humanizePlatform(device.platform)} • ${humanizeStatus(device.status)} • ${lastActivityCopy(device)}`,
    viewport,
    sections: [
      renderPermissionsNotice({
        platform: device.platform,
        checks: permissionChecks
      }),
      renderNoticeBanner({
        kind: "success",
        eyebrow: "Device",
        title: "This device is ready for the next step",
        message: "Prompting, permissions, and session actions all stay grouped under this one device.",
        nextStep: "Choose the action you want to open next."
      }),
      renderPromptCard({
        title: "Prompt this device",
        prompt: "Ask DeskPilot to guide the next step without opening remote control yet.",
        primaryAction: "Open prompt"
      }),
      renderList({
        rows: [
          renderListRow({
            label: "Permissions",
            supportingText: "Full access stays visible here before a live session begins.",
            badge: "next"
          }),
          renderListRow({
            label: "Session",
            supportingText: "Remote session setup stays separate from prompt-only help.",
            badge: "next"
          }),
          ...buildUploadRowsForDevice(deviceUploads)
        ]
      })
    ]
  });
}

export function renderDeviceDetailFromSyncEngine(syncEngine, options = {}) {
  return renderDeviceDetailShell({
    deviceId: options.deviceId ?? null,
    syncSnapshot: syncEngine.getSnapshot(),
    permissionChecks: options.permissionChecks || {},
    viewport: options.viewport || "mobile"
  });
}

export async function renderDeviceDetailFromFirestore({
  accountId,
  deviceId = null,
  firestore = null,
  sync = null,
  permissionChecks = {},
  viewport = "mobile"
}) {
  try {
    const snapshot = await loadWebAccountSnapshot({
      accountId,
      firestore,
      sync
    });

    if (shouldRenderSyncFailurePage(snapshot)) {
      return renderSyncFailurePage({
        syncStatus: snapshot.syncStatus,
        viewport
      });
    }

    return renderDeviceDetailShell({
      deviceId,
      syncSnapshot: snapshot,
      permissionChecks,
      viewport
    });
  } catch (error) {
    return renderUserFacingErrorPage({
      source: "sync",
      error,
      viewport
    });
  }
}

export function createWebPromptRequestEnvelope({
  accountId,
  deviceId,
  queueItemId = null,
  prompt,
  mode = "guided",
  messageId = createGeneratedMessageId("web-prompt-request"),
  createdAt = new Date().toISOString()
}) {
  return createEnvelope({
    kind: "prompt_request",
    accountId,
    deviceId,
    sessionId: null,
    messageId,
    createdAt,
    payload: {
      mode,
      prompt,
      queueItemId
    }
  });
}

export function createWebPromptResponseEnvelope({
  accountId,
  deviceId,
  sessionId = null,
  responseText,
  result,
  messageId = createGeneratedMessageId("web-prompt-response"),
  createdAt = new Date().toISOString()
}) {
  return createEnvelope({
    kind: "prompt_response",
    accountId,
    deviceId,
    sessionId,
    messageId,
    createdAt,
    payload: {
      responseText,
      result
    }
  });
}

export async function submitWebPrompt({
  requestEnvelope,
  firestore = null,
  persistPromptRequest = null,
  now = () => new Date().toISOString()
}) {
  const request = parseEnvelope(requestEnvelope);

  if (request.kind !== "prompt_request") {
    throw new Error("DeskPilot can only submit prompt_request envelopes.");
  }

  const persisted = persistPromptRequest
    ? await persistPromptRequest({
        request,
        firestore,
        now
      })
    : await queuePromptRequest({
        request,
        firestore,
        now
      });

  return {
    ...persisted,
    requestEnvelope: createWebPromptRequestEnvelope({
      accountId: request.accountId,
      deviceId: request.deviceId,
      queueItemId: persisted.queueItemId,
      prompt: request.payload.prompt,
      mode: request.payload.mode,
      messageId: request.messageId,
      createdAt: request.createdAt
    })
  };
}

export function renderPromptUi({
  state,
  requestEnvelope,
  responseEnvelope = null,
  permissionChecks = {},
  viewport = "mobile"
}) {
  const request = parseEnvelope(requestEnvelope);

  if (request.kind !== "prompt_request") {
    throw new Error("Prompt UI requires a prompt_request envelope.");
  }

  switch (state) {
    case "compose":
      return renderPageShell({
        eyebrow: "DeskPilot",
        title: "Ask for the next step",
        intro: "Keep your message short so DeskPilot can answer clearly on a phone-sized screen.",
        viewport,
        sections: [
          renderPermissionsNotice({
            platform: inferPlatformFromDeviceId(request.deviceId),
            checks: permissionChecks
          }),
          renderPromptCard({
            title: "Your prompt",
            prompt: request.payload.prompt,
            primaryAction: "Send prompt"
          }),
          renderList({
            rows: [
              renderListRow({
                label: "Prompt mode",
                supportingText: humanizePromptMode(request.payload.mode),
                badge: request.payload.mode
              }),
              renderListRow({
                label: "Target device",
                supportingText: `This prompt is ready for ${request.deviceId || "the selected device"}.`,
                badge: "ready"
              })
            ]
          })
        ]
      });
    case "submitting":
      return renderPageShell({
        eyebrow: "DeskPilot",
        title: "Sending your prompt",
        intro: "DeskPilot is preparing a clear reply for this device.",
        viewport,
        sections: [
          renderPermissionsNotice({
            platform: inferPlatformFromDeviceId(request.deviceId),
            checks: permissionChecks
          }),
          renderNoticeBanner({
            kind: "success",
            eyebrow: "Prompt",
            title: "Prompt is on the way",
            message: "Keep this screen open while DeskPilot sends your request.",
            nextStep: "A reply will appear here as soon as it is ready."
          }),
          renderPromptCard({
            title: "Sending now",
            prompt: request.payload.prompt,
            primaryAction: "Sending"
          })
        ]
      });
    case "result": {
      if (!responseEnvelope) {
        return renderUserFacingErrorPage({
          source: "sync",
          error: "DeskPilot could not find the saved reply for this prompt.",
          viewport
        });
      }

      const response = parseEnvelope(responseEnvelope);

      if (response.kind !== "prompt_response") {
        return renderUserFacingErrorPage({
          source: "sync",
          error: "DeskPilot found a prompt update, but the saved reply format was not ready yet.",
          viewport
        });
      }

      return renderPageShell({
        eyebrow: "DeskPilot",
        title: "Reply ready",
        intro: "DeskPilot answered with the next step in plain-English.",
        viewport,
        sections: [
          renderPermissionsNotice({
            platform: inferPlatformFromDeviceId(request.deviceId),
            checks: permissionChecks
          }),
          renderNoticeBanner({
            kind: response.payload.result.kind === "error" ? "error" : response.payload.result.kind === "warning" ? "warning" : "success",
            eyebrow: "Reply",
            title: response.payload.result.title,
            message: response.payload.result.message,
            nextStep: response.payload.result.nextStep
          }),
          renderPromptCard({
            title: "Your original prompt",
            prompt: request.payload.prompt,
            primaryAction: "Ask another question"
          }),
          renderList({
            rows: [
              renderListRow({
                label: "DeskPilot reply",
                supportingText: response.payload.responseText,
                badge: "reply"
              })
            ]
          }),
          renderDisclosure({
            eyebrow: "More detail",
            title: "Reply detail",
            summary: "DeskPilot keeps the short answer first. Open this only if you want the longer version.",
            details: response.payload.result.details || []
          })
        ]
      });
    }
    default:
      throw new Error(`Unsupported prompt UI state: ${state}`);
  }
}

export function renderPromptUiFromSyncSnapshot({
  requestEnvelope,
  syncSnapshot,
  permissionChecks = {},
  viewport = "mobile"
}) {
  const request = parseEnvelope(requestEnvelope);

  if (request.kind !== "prompt_request") {
    throw new Error("Prompt UI requires a prompt_request envelope.");
  }

  const queueItemId = request.payload.queueItemId || request.messageId;
  const queueItem = (syncSnapshot?.queueItems ?? []).find((item) => item.queueItemId === queueItemId) || null;

  if (!queueItem) {
    return renderPromptUi({
      state: queueItemId ? "submitting" : "compose",
      requestEnvelope,
      permissionChecks,
      viewport
    });
  }

  const statusCopy = promptQueueStateCopy(queueItem);

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: statusCopy.pageTitle,
    intro: statusCopy.intro,
    viewport,
    sections: [
      renderPermissionsNotice({
        platform: inferPlatformFromDeviceId(request.deviceId),
        checks: permissionChecks
      }),
      renderNoticeBanner({
        kind: statusCopy.kind,
        eyebrow: "Prompt",
        title: statusCopy.title,
        message: statusCopy.message,
        nextStep: statusCopy.nextStep
      }),
      renderPromptCard({
        title: statusCopy.promptTitle,
        prompt: request.payload.prompt,
        primaryAction: statusCopy.primaryAction
      }),
      renderList({
        rows: [
          renderListRow({
            label: "Request status",
            supportingText: statusCopy.statusLine,
            badge: queueItem.status,
            meta: queueItem.queueItemId
          }),
          renderListRow({
            label: statusCopy.replyLabel,
            supportingText: statusCopy.replyText,
            badge: statusCopy.replyBadge,
            meta: queueItem.deviceId
          }),
          renderListRow({
            label: "Latest update",
            supportingText: queueItem.updatedAt || queueItem.createdAt || "Waiting for the next update.",
            badge: "time"
          })
        ]
      }),
      renderDisclosure({
        eyebrow: "More detail",
        title: "Request detail",
        summary: "The short reply stays above. Open this only when you need ids, timing, or error detail.",
        details: buildPromptDetailList(queueItem, statusCopy.detailText)
      })
    ]
  });
}

export async function renderPromptUiFromFirestore({
  accountId,
  requestEnvelope,
  firestore = null,
  sync = null,
  permissionChecks = {},
  viewport = "mobile"
}) {
  try {
    const snapshot = await loadWebAccountSnapshot({
      accountId,
      firestore,
      sync
    });

    if (shouldRenderSyncFailurePage(snapshot)) {
      return renderSyncFailurePage({
        syncStatus: snapshot.syncStatus,
        viewport
      });
    }

    return renderPromptUiFromSyncSnapshot({
      requestEnvelope,
      syncSnapshot: snapshot,
      permissionChecks,
      viewport
    });
  } catch (error) {
    return renderUserFacingErrorPage({
      source: "sync",
      error,
      viewport
    });
  }
}

export function renderPermissionsNotice({
  platform = "web",
  checks = {}
}) {
  const evaluation = evaluatePermissions({ platform, checks });

  return renderNoticeBanner({
    kind:
      evaluation.notice.kind === "error"
        ? "error"
        : evaluation.notice.kind === "warning"
          ? "warning"
          : "success",
    eyebrow: "Permissions",
    title: evaluation.notice.title,
    message: evaluation.notice.message,
    nextStep:
      evaluation.fullAccessEnabledByDefault && evaluation.state === "allowed"
        ? `${evaluation.notice.nextStep} Full access is on by default for the owner.`
        : evaluation.fullAccessEnabledByDefault
          ? `Full access is on by default for the owner. ${evaluation.notice.nextStep}`
          : evaluation.notice.nextStep
  });
}

export async function startWebRemoteSession({
  signalingService = createSignalingService(),
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  mode = "prompt"
}) {
  return callPersistedWebJoin({
    signalingService,
    authenticatedAccountId,
    accountId,
    deviceId,
    sessionId,
    mode
  });
}

export async function startWebRemoteSessionWithSync({
  syncEngine,
  signalingService = createSignalingService(),
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  mode = "prompt"
}) {
  const joinResult = await startWebRemoteSession({
    signalingService,
    authenticatedAccountId,
    accountId,
    deviceId,
    sessionId,
    mode
  });

  if (!joinResult?.ok) {
    return {
      joinResult,
      syncSnapshot: syncEngine.noteFailure(
        joinResult?.result?.message || "DeskPilot could not refresh this live session."
      )
    };
  }

  return {
    joinResult,
    syncSnapshot: refreshWebSessionSync({
      syncEngine,
      signalingService,
      accountId
    })
  };
}

export function refreshWebSessionSync({
  syncEngine,
  signalingService,
  accountId
}) {
  if (typeof signalingService?.getAccountSnapshot !== "function") {
    throw new Error("Web session sync requires signalingService.getAccountSnapshot().");
  }

  const remoteSnapshot = signalingService.getAccountSnapshot(accountId);

  return syncEngine.applyRemoteSnapshot({
    account: remoteSnapshot.account,
    devices: remoteSnapshot.devices,
    queueItems: remoteSnapshot.queueItems,
    sessions: remoteSnapshot.sessions,
    uploads: remoteSnapshot.uploads,
    receivedAt: remoteSnapshot.lastSyncedAt || new Date().toISOString()
  });
}

export function renderRemoteSessionShell({
  joinResult,
  sessionState = "active",
  captureState = null,
  controlState = null,
  qualityLabel = null,
  devicePlatform = "web",
  permissionChecks = {},
  viewport = "mobile"
}) {
  if (!joinResult?.ok) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "Session join was rejected",
      intro: "DeskPilot keeps live session access tied to the signed-in account.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "warning",
          eyebrow: "Session",
          title: joinResult?.result?.title || "Session join was rejected",
          message: joinResult?.result?.message || "DeskPilot could not open this session.",
          nextStep: joinResult?.result?.nextStep || "Check your account and try again."
        })
      ]
    });
  }

  const stateNotice =
    sessionState === "reconnecting"
      ? {
          kind: "warning",
          title: "Trying to reconnect this session",
          message:
            joinResult?.result?.title === "Trying to reconnect this session"
              ? joinResult?.result?.message || "DeskPilot is keeping the session tied to your account while it reconnects."
              : "DeskPilot is keeping the session tied to your account while it reconnects.",
          nextStep:
            joinResult?.result?.title === "Trying to reconnect this session"
              ? joinResult?.result?.nextStep || "Stay on this screen while the session comes back."
              : "Stay on this screen while the session comes back."
        }
      : {
          kind: "success",
          title: joinResult.result.title,
          message: joinResult.result.message,
          nextStep: joinResult.result.nextStep
        };

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: "Live session",
    intro: "This screen monitors the session itself. Remote control opens on a separate screen.",
    viewport,
    sections: [
      renderPermissionsNotice({
        platform: devicePlatform,
        checks: permissionChecks
      }),
      renderNoticeBanner(stateNotice),
      renderList({
        rows: [
          renderListRow({
            label: "Connected device",
            supportingText: `This session is tied to ${joinResult.session.deviceId} under account ${joinResult.session.accountId}.`,
            badge: sessionState
          }),
          renderListRow({
            label: "Live health",
            supportingText: sessionRuntimeHealthCopy({
              status: sessionState,
              captureState,
              controlState,
              qualityLabel
            }),
            badge: sessionHealthBadge({
              status: sessionState,
              qualityLabel
            })
          }),
          renderListRow({
            label: "Remote control",
            supportingText: "Remote control opens on its own screen when you are ready for that step.",
            badge: "separate"
          })
        ]
      }),
      renderDisclosure({
        eyebrow: "More detail",
        title: "Connection detail",
        summary: "Keep this collapsed unless you are checking the session id or reconnect state.",
        details: [
          `Session id: ${joinResult.session.sessionId}`,
          `Device id: ${joinResult.session.deviceId}`,
          `Account id: ${joinResult.session.accountId}`,
          `Live state: ${sessionState}`,
          `Capture state: ${captureState || "not reported yet"}`,
          `Control state: ${controlState || "not reported yet"}`,
          `Session quality: ${qualityLabel || "not reported yet"}`
        ]
      }),
      renderPromptCard({
        title: "Keep watching this session",
        prompt: "Stay here for session updates, then open the separate remote control screen only when you need it.",
        primaryAction: "Open remote control screen"
      })
    ]
  });
}

export function renderRemoteSessionFromSyncEngine(syncEngine, options = {}) {
  return renderRemoteSessionFromSnapshot({
    syncSnapshot: syncEngine.getSnapshot(),
    ...options
  });
}

export async function renderRemoteSessionFromFirestore({
  accountId,
  sessionId = null,
  firestore = null,
  sync = null,
  devicePlatform = null,
  permissionChecks = {},
  viewport = "mobile"
}) {
  try {
    const snapshot = await loadWebAccountSnapshot({
      accountId,
      firestore,
      sync
    });

    if (shouldRenderSyncFailurePage(snapshot)) {
      return renderSyncFailurePage({
        syncStatus: snapshot.syncStatus,
        viewport
      });
    }

    return renderRemoteSessionFromSnapshot({
      syncSnapshot: snapshot,
      sessionId,
      devicePlatform,
      permissionChecks,
      viewport
    });
  } catch (error) {
    return renderUserFacingErrorPage({
      source: "sync",
      error,
      viewport
    });
  }
}

export function renderRemoteControlFromSyncEngine(syncEngine, options = {}) {
  return renderRemoteControlFromSnapshot({
    syncSnapshot: syncEngine.getSnapshot(),
    ...options
  });
}

export async function renderRemoteControlFromFirestore({
  accountId,
  sessionId = null,
  firestore = null,
  sync = null,
  devicePlatform = null,
  permissionChecks = {},
  viewport = "mobile"
}) {
  try {
    const snapshot = await loadWebAccountSnapshot({
      accountId,
      firestore,
      sync
    });

    if (shouldRenderSyncFailurePage(snapshot)) {
      return renderSyncFailurePage({
        syncStatus: snapshot.syncStatus,
        viewport
      });
    }

    return renderRemoteControlFromSnapshot({
      syncSnapshot: snapshot,
      sessionId,
      devicePlatform,
      permissionChecks,
      viewport
    });
  } catch (error) {
    return renderUserFacingErrorPage({
      source: "sync",
      error,
      viewport
    });
  }
}

function renderRemoteSessionFromSnapshot({
  syncSnapshot,
  sessionId = null,
  devicePlatform = null,
  permissionChecks = {},
  viewport = "mobile"
}) {
  const snapshot = syncSnapshot || {};
  const session = (snapshot.sessions ?? []).find((entry) => entry.sessionId === sessionId);
  const relatedUploads = getSessionUploads(snapshot, sessionId);

  if (!sessionId) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "Choose a session first",
      intro: "DeskPilot can only load a live session after it has a synced session id.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "success",
          title: "No live session is selected",
          message: "Open session history or start from a device to choose the session you want.",
          nextStep: "Pick a synced session and try again."
        })
      ]
    });
  }

  if (!session) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "This session is no longer live",
      intro: "DeskPilot removed the live session view because the latest synced account state no longer includes it.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "warning",
          title: "The live session has gone stale",
          message: `DeskPilot could not find ${sessionId} in the latest synced session list.`,
          nextStep: "Return to session history or start a new session from the device page."
        })
      ]
    });
  }

  if (["completed", "failed", "cancelled"].includes(session.status)) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: terminalSessionTitle(session.status),
      intro: "The shared session state shows that this live session is no longer active.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: session.status === "failed" ? "warning" : "success",
          title: terminalSessionNoticeTitle(session.status),
          message: session.previewMessage || "DeskPilot finished this session and moved it out of the live view.",
          nextStep: sessionNextActionCopy(session)
        }),
        renderList({
          rows: [
            renderListRow({
              label: session.title || `Session ${session.sessionId}`,
              supportingText: `${humanizeSessionStatus(session.status)} • ${sessionTimeCopy(session)}`,
              badge: session.status
            }),
            ...buildSessionUploadRows(relatedUploads)
          ]
        })
      ]
    });
  }

  return renderRemoteSessionShell({
    joinResult: {
      ok: true,
      result: {
        title: session.status === "reconnecting" ? "Trying to reconnect this session" : "Session join is ready",
        message: buildSessionPreviewMessage(session, relatedUploads),
        nextStep: sessionNextActionCopy(session)
      },
      session: {
        accountId: snapshot.accountId || session.ownerUid || null,
        deviceId: session.deviceId,
        sessionId: session.sessionId
      }
    },
    sessionState: session.status === "reconnecting" ? "reconnecting" : "active",
    captureState: session.captureState || null,
    controlState: session.controlState || null,
    qualityLabel: session.qualityLabel || null,
    devicePlatform: devicePlatform || inferPlatformFromDeviceId(session.deviceId),
    permissionChecks,
    viewport
  });
}

function renderRemoteControlFromSnapshot({
  syncSnapshot,
  sessionId = null,
  devicePlatform = null,
  permissionChecks = {},
  viewport = "mobile"
}) {
  const snapshot = syncSnapshot || {};
  const session = (snapshot.sessions ?? []).find((entry) => entry.sessionId === sessionId);
  const sessionPreview = session
    ? buildSessionPreviewMessage(session, getSessionUploads(snapshot, sessionId))
    : null;

  if (!sessionId || !session) {
    return renderRemoteControlScreen({
      joinResult: {
        ok: false,
        result: {
          title: "Remote control is not ready",
          message: "DeskPilot could not find that live session in the latest synced account state.",
          nextStep: "Return to session history and choose an active session."
        }
      },
      viewport
    });
  }

  if (["completed", "failed", "cancelled"].includes(session.status)) {
    return renderRemoteControlScreen({
      joinResult: {
        ok: false,
        result: {
          title: terminalSessionNoticeTitle(session.status),
          message: session.previewMessage || "DeskPilot no longer treats this session as live.",
          nextStep: sessionNextActionCopy(session)
        }
      },
      viewport
    });
  }

  return renderRemoteControlScreen({
    joinResult: {
      ok: true,
      result: {
        title: session.status === "reconnecting" ? "Control screen is reconnecting" : "Control screen is ready",
        message: sessionPreview,
        nextStep: sessionNextActionCopy(session)
      },
      session: {
        accountId: snapshot.accountId || session.ownerUid || null,
        deviceId: session.deviceId,
        sessionId: session.sessionId
      }
    },
    controlState: session.status === "reconnecting" ? "reconnecting" : session.controlState || "ready",
    captureState: session.captureState || null,
    qualityLabel: session.qualityLabel || null,
    previewMessage: sessionPreview,
    devicePlatform: devicePlatform || inferPlatformFromDeviceId(session.deviceId),
    permissionChecks,
    viewport
  });
}

export function renderRemoteControlScreen({
  joinResult,
  controlState = "ready",
  captureState = null,
  qualityLabel = null,
  previewMessage = null,
  devicePlatform = "web",
  permissionChecks = {},
  viewport = "mobile"
}) {
  const resolvedTitle = remoteControlScreenBannerTitle({
    controlState,
    captureState,
    qualityLabel,
    fallbackTitle: joinResult?.result?.title
  });
  const fallbackMessage = remoteControlScreenBannerMessage({
    controlState,
    captureState,
    qualityLabel
  });
  const fallbackNextStep = remoteControlScreenNextStep({
    controlState,
    captureState,
    qualityLabel
  });
  const shouldPreferFallbackCopy = joinResult?.result?.title !== resolvedTitle;

  if (!joinResult?.ok) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "Remote control is not ready",
      intro: "DeskPilot could not open the separate control screen for this session.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "warning",
          eyebrow: "Remote control",
          title: joinResult?.result?.title || "Remote control is not ready",
          message: joinResult?.result?.message || "This session could not open the control screen.",
          nextStep: joinResult?.result?.nextStep || "Return to the session screen and try again."
        })
      ]
    });
  }

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: "Remote control",
    intro: "This screen is only for control and live viewing. Prompting stays on a different screen.",
    viewport,
    sections: [
      renderPermissionsNotice({
        platform: devicePlatform,
        checks: permissionChecks
      }),
      renderNoticeBanner({
        kind: remoteControlScreenBannerKind({
          controlState,
          captureState,
          qualityLabel
        }),
        eyebrow: "Remote control",
        title: resolvedTitle,
        message: previewMessage || (shouldPreferFallbackCopy ? fallbackMessage : joinResult?.result?.message || fallbackMessage),
        nextStep: shouldPreferFallbackCopy
          ? fallbackNextStep
          : joinResult?.result?.nextStep || fallbackNextStep
      }),
      renderList({
        rows: [
          renderListRow({
            label: "Session",
            supportingText: `Control is tied to session ${joinResult.session.sessionId} on device ${joinResult.session.deviceId}.`,
            badge: remoteControlScreenModeBadge(controlState)
          }),
          renderListRow({
            label: "Control mode",
            supportingText: remoteControlScreenModeCopy(controlState),
            badge: remoteControlScreenModeBadge(controlState)
          }),
          renderListRow({
            label: "Session quality",
            supportingText: remoteControlScreenQualityCopy(qualityLabel),
            badge: remoteControlScreenQualityBadge(qualityLabel)
          }),
          renderListRow({
            label: "Live view",
            supportingText: remoteControlScreenCaptureCopy(captureState),
            badge: remoteControlScreenCaptureBadge(captureState)
          }),
          renderListRow({
            label: "Screen surface",
            supportingText: "The shared screen view belongs here instead of the prompt or session-summary pages.",
            badge: "separate"
          })
        ]
      }),
      renderDisclosure({
        eyebrow: "More detail",
        title: "Control detail",
        summary: "The control surface stays clean by default. Open this only if you need the underlying session ids.",
        details: [
          `Session id: ${joinResult.session.sessionId}`,
          `Device id: ${joinResult.session.deviceId}`,
          `Control state: ${controlState}`,
          `Capture state: ${captureState || "not reported yet"}`,
          `Session quality: ${qualityLabel || "not reported yet"}`
        ]
      })
    ]
  });
}

export function renderSessionHistory({
  syncSnapshot,
  viewport = "mobile"
}) {
  const sessions = syncSnapshot?.sessions ?? [];

  if (sessions.length === 0) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "No help sessions yet",
      intro: "Past and active sessions will appear here as soon as you start helping a device.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "success",
          eyebrow: "History",
          title: "Your session history is still empty",
          message: "DeskPilot is ready to show live and past help sessions for this account.",
          nextStep: "Start a prompt or live session to create the first entry."
        }),
        renderPromptCard({
          title: "Start the first help session",
          prompt: "Once a session begins, this page will show its status, timing, and next step in plain-English.",
          primaryAction: "Open devices"
        })
      ]
    });
  }

  const rows = sessions.map((session) =>
    renderListRow({
      label: session.title || `Session ${session.sessionId}`,
      supportingText: [
        humanizeSessionStatus(session.status),
        session.previewMessage || null,
        sessionRuntimeHealthCopy(session),
        sessionNextActionCopy(session),
        sessionUploadCopy((syncSnapshot?.uploads ?? []).filter((upload) => upload.sessionId === session.sessionId))
      ]
        .filter(Boolean)
        .join(" • "),
      badge: session.status,
      meta: sessionTimeCopy(session)
    })
  );

  const liveSessionCount = sessions.filter((session) =>
    ["pending", "ready", "active", "reconnecting"].includes(session.status)
  ).length;
  const failedSessionCount = sessions.filter((session) => session.status === "failed").length;

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: "Session history",
    intro: "This list keeps past and active help sessions easy to scan on a small screen.",
    viewport,
    sections: [
      renderNoticeBanner(
        failedSessionCount > 0
          ? {
              kind: "warning",
              eyebrow: "History",
              title: "Some sessions need another try",
              message: `${failedSessionCount} session${failedSessionCount === 1 ? "" : "s"} ended with a problem.`,
              nextStep: "Review the failed row and start a fresh session if you still need help."
            }
          : liveSessionCount > 0
            ? {
                kind: "success",
                eyebrow: "History",
                title: "A live session is still in progress",
                message: `${liveSessionCount} session${liveSessionCount === 1 ? "" : "s"} ${liveSessionCount === 1 ? "is" : "are"} still active or getting ready.`,
                nextStep: "Open the active session when you want to continue."
              }
            : {
                kind: "success",
                eyebrow: "History",
                title: "Session history is up to date",
                message: "Completed sessions stay here so you can review what happened without digging through logs.",
                nextStep: "Open devices when you want to start another session."
              }
      ),
      renderList({ rows })
    ]
  });
}

export async function renderSessionHistoryFromFirestore({
  accountId,
  firestore = null,
  sync = null,
  viewport = "mobile"
}) {
  try {
    const snapshot = await loadWebAccountSnapshot({
      accountId,
      firestore,
      sync
    });

    if (shouldRenderSyncFailurePage(snapshot)) {
      return renderSyncFailurePage({
        syncStatus: snapshot.syncStatus,
        viewport
      });
    }

    return renderSessionHistory({
      syncSnapshot: snapshot,
      viewport
    });
  } catch (error) {
    return renderUserFacingErrorPage({
      source: "sync",
      error,
      viewport
    });
  }
}

export function renderPlainEnglishFeed({
  syncSnapshot,
  viewport = "mobile"
}) {
  const items = buildPlainEnglishFeedItems(syncSnapshot);

  if (items.length === 0) {
    return renderPageShell({
      eyebrow: "DeskPilot",
      title: "Activity feed",
      intro: "Short updates will appear here as soon as DeskPilot has something worth your attention.",
      viewport,
      sections: [
        renderNoticeBanner({
          kind: "success",
          eyebrow: "Feed",
          title: "Short updates, not logs",
          message: "DeskPilot will translate sync, queue, and session changes into plain-English when activity starts.",
          nextStep: "Keep using your account normally and return here when something changes."
        })
      ]
    });
  }

  const rows = items.map((item) =>
    renderListRow({
      label: item.title,
      supportingText: item.message,
      badge: item.badge,
      meta: [item.timeCopy, item.nextStep ? `Next: ${item.nextStep}` : null]
        .filter(Boolean)
        .join(" • ")
    })
  );

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: "Activity feed",
    intro: "Short updates from sync, help requests, and live sessions stay readable here.",
    viewport,
    sections: [
      renderNoticeBanner({
        kind: "success",
        eyebrow: "Feed",
        title: "Short updates, not logs",
        message: "DeskPilot keeps this feed readable even when the system is retrying or recovering.",
        nextStep: "Open the row that needs action and ignore the rest."
      }),
      renderList({ rows })
    ]
  });
}

export async function renderPlainEnglishFeedFromFirestore({
  accountId,
  firestore = null,
  sync = null,
  viewport = "mobile"
}) {
  try {
    const snapshot = await loadWebAccountSnapshot({
      accountId,
      firestore,
      sync
    });

    if (shouldRenderSyncFailurePage(snapshot)) {
      return renderSyncFailurePage({
        syncStatus: snapshot.syncStatus,
        viewport
      });
    }

    return renderPlainEnglishFeed({
      syncSnapshot: snapshot,
      viewport
    });
  } catch (error) {
    return renderUserFacingErrorPage({
      source: "sync",
      error,
      viewport
    });
  }
}

function promptQueueStateCopy(queueItem) {
  switch (queueItem.status) {
    case "queued":
      return {
        kind: "success",
        pageTitle: "Request saved",
        intro: "DeskPilot saved your help request and is waiting to pick it up.",
        title: "Your prompt is queued",
        message: queueItem.summary || "DeskPilot saved this help request and is waiting for the next available worker.",
        nextStep: "Keep this page open or check the activity feed for updates.",
        promptTitle: "Your prompt",
        primaryAction: "Queued",
        statusLine: "Saved and waiting for the next worker.",
        replyLabel: "What happens next",
        replyText: "DeskPilot will move this request into active work as soon as it is claimed.",
        replyBadge: "queued",
        detailText: queueItem.sessionId ? `Session ${queueItem.sessionId}` : null
      };
    case "claimed":
    case "in_progress":
      return {
        kind: "success",
        pageTitle: "Working on your request",
        intro: "DeskPilot picked up your request and is moving through the next step.",
        title: "Help is in progress",
        message: queueItem.summary || "DeskPilot is already working through this request.",
        nextStep: "Stay here for progress updates or open the activity feed.",
        promptTitle: "Your original prompt",
        primaryAction: "Working",
        statusLine: queueItem.status === "claimed"
          ? "A worker claimed this request."
          : "DeskPilot is actively working on this request.",
        replyLabel: "Current update",
        replyText: queueItem.summary || "DeskPilot is still preparing a clear reply.",
        replyBadge: "working",
        detailText: queueItem.sessionId ? `Session ${queueItem.sessionId}` : null
      };
    case "waiting_on_owner":
      return {
        kind: "warning",
        pageTitle: "DeskPilot needs your reply",
        intro: "DeskPilot is waiting for your next decision before it can continue.",
        title: "A decision is needed",
        message: queueItem.summary || "DeskPilot is waiting for your next decision before it can continue.",
        nextStep: "Open the related device or reply when you are ready.",
        promptTitle: "Your original prompt",
        primaryAction: "Review update",
        statusLine: "This request is paused until you respond.",
        replyLabel: "Latest update",
        replyText: queueItem.summary || "DeskPilot is ready for your next reply.",
        replyBadge: "waiting",
        detailText: queueItem.sessionId ? `Session ${queueItem.sessionId}` : null
      };
    case "completed":
      return {
        kind: "success",
        pageTitle: "Reply ready",
        intro: "DeskPilot finished this request and saved the result to your account.",
        title: "Your reply is ready",
        message: queueItem.summary || "DeskPilot finished this request successfully.",
        nextStep: "Review the answer below or open the activity feed for more context.",
        promptTitle: "Your original prompt",
        primaryAction: "Done",
        statusLine: "This request finished successfully.",
        replyLabel: "Reply",
        replyText: queueItem.summary || "DeskPilot finished this request successfully.",
        replyBadge: "done",
        detailText: queueItem.closedAt
          ? `Finished ${queueItem.closedAt}`
          : queueItem.sessionId
            ? `Session ${queueItem.sessionId}`
            : null
      };
    case "failed":
      return {
        kind: "warning",
        pageTitle: "This request needs another try",
        intro: "DeskPilot could not finish this request cleanly.",
        title: "Something blocked the reply",
        message: queueItem.errorMessage || queueItem.summary || "DeskPilot could not finish this request.",
        nextStep: "Retry the prompt or open the related device for more help.",
        promptTitle: "Your original prompt",
        primaryAction: "Retry",
        statusLine: "This request ended with a problem.",
        replyLabel: "Latest update",
        replyText: queueItem.errorMessage || queueItem.summary || "DeskPilot could not finish this request.",
        replyBadge: "warning",
        detailText: queueItem.errorCode ? `Error code: ${queueItem.errorCode}` : null
      };
    case "cancelled":
      return {
        kind: "info",
        pageTitle: "This request was cancelled",
        intro: "DeskPilot recorded that this prompt is no longer active.",
        title: "The request is closed",
        message: queueItem.summary || "This request is no longer active.",
        nextStep: "Start a new prompt whenever you are ready.",
        promptTitle: "Your original prompt",
        primaryAction: "Closed",
        statusLine: "This request was cancelled.",
        replyLabel: "Latest update",
        replyText: queueItem.summary || "DeskPilot recorded that this request is no longer active.",
        replyBadge: "closed",
        detailText: queueItem.closedAt ? `Finished ${queueItem.closedAt}` : null
      };
    default:
      return {
        kind: "success",
        pageTitle: "Prompt update",
        intro: "DeskPilot recorded a new prompt update.",
        title: "There is a new update",
        message: queueItem.summary || "DeskPilot recorded a new queue update.",
        nextStep: "Open the activity feed when you want more context.",
        promptTitle: "Your original prompt",
        primaryAction: "Open feed",
        statusLine: "A new update was saved for this request.",
        replyLabel: "Latest update",
        replyText: queueItem.summary || "DeskPilot recorded a new queue update.",
        replyBadge: "update",
        detailText: null
      };
  }
}

function buildPromptDetailList(queueItem, statusDetailText = null) {
  return [
    `Queue item id: ${queueItem.queueItemId}`,
    `Device id: ${queueItem.deviceId}`,
    queueItem.sessionId ? `Session id: ${queueItem.sessionId}` : null,
    statusDetailText,
    queueItem.errorCode ? `Error code: ${queueItem.errorCode}` : null,
    queueItem.closedAt ? `Closed at: ${queueItem.closedAt}` : null,
    queueItem.claimedAt ? `Claimed at: ${queueItem.claimedAt}` : null
  ].filter(Boolean);
}

function createGeneratedMessageId(prefix) {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

function buildUploadRowsForDevice(uploads) {
  if (!uploads.length) {
    return [
      renderListRow({
        label: "Saved files",
        supportingText: "No upload or artifact metadata is visible for this device yet.",
        badge: "empty"
      })
    ];
  }

  return uploads.slice(0, 2).map((upload) =>
    renderListRow({
      label: upload.displayName || summarizeUploadName(upload.path),
      supportingText: [
        upload.uploadKind === "artifact" ? "Artifact" : "Upload",
        humanizeUploadStatus(upload.status),
        upload.sessionId ? `Linked session ${upload.sessionId}` : "Device file"
      ].join(" • "),
      badge: upload.status
    })
  );
}

async function callPersistedWebJoin({
  signalingService,
  authenticatedAccountId,
  accountId,
  deviceId,
  sessionId,
  mode
}) {
  const payload = {
    authenticatedAccountId,
    accountId,
    deviceId,
    sessionId,
    mode
  };

  if (typeof signalingService?.joinPersistedSession !== "function") {
    return signalingService.joinSession(payload);
  }

  try {
    return await signalingService.joinPersistedSession(payload);
  } catch (error) {
    if (!shouldFallbackToLegacyWebJoin(error)) {
      throw error;
    }

    return signalingService.joinSession(payload);
  }
}

function shouldFallbackToLegacyWebJoin(error) {
  const text = typeof error?.message === "string"
    ? error.message.toLowerCase()
    : "";

  return text.includes("deskpilot needs deskpilot_firebase_project_id")
    || text.includes("gcloud_project");
}

function getSessionUploads(syncSnapshot = {}, sessionId = null) {
  return (syncSnapshot.uploads ?? [])
    .filter((upload) => upload.sessionId === sessionId)
    .sort((left, right) => (right.updatedAt ?? "").localeCompare(left.updatedAt ?? ""));
}

function buildSessionUploadRows(uploads) {
  if (!uploads.length) {
    return [
      renderListRow({
        label: "Saved files",
        supportingText: "No saved files were recorded for this session yet.",
        badge: "empty"
      })
    ];
  }

  return uploads.slice(0, 2).map((upload) =>
    renderListRow({
      label: upload.displayName || summarizeUploadName(upload.path),
      supportingText: [
        upload.uploadKind === "artifact" ? "Artifact" : "Upload",
        humanizeUploadStatus(upload.status),
        upload.queueItemId ? `From request ${upload.queueItemId}` : "Saved during this session"
      ].join(" • "),
      badge: upload.status
    })
  );
}

function buildSessionPreviewMessage(session, uploads = []) {
  const uploadCopy = sessionUploadCopy(uploads);

  if (!uploadCopy) {
    return session.previewMessage || "DeskPilot is keeping this session up to date.";
  }

  return [session.previewMessage || null, uploadCopy]
    .filter(Boolean)
    .join(" ");
}

function sessionUploadCopy(uploads) {
  if (!uploads.length) {
    return null;
  }

  const latestUpload = uploads[0];
  const fileName = latestUpload.displayName || summarizeUploadName(latestUpload.path);

  if (latestUpload.status === "failed") {
    return `Saved file ${fileName} needs another try.`;
  }

  if (latestUpload.status === "uploading") {
    return `Saved file ${fileName} is still uploading.`;
  }

  if (latestUpload.status === "cancelled") {
    return `Saved file ${fileName} was cancelled before it finished.`;
  }

  return `Saved file ${fileName} is ready to open.`;
}

function humanizePlatform(platform) {
  if (platform === "mac") {
    return "Mac";
  }

  if (platform === "windows") {
    return "Windows";
  }

  return "Web";
}

function humanizeStatus(status) {
  switch (status) {
    case "online":
      return "ready now";
    case "offline":
      return "offline";
    case "connecting":
      return "connecting";
    case "needs_attention":
      return "needs attention";
    default:
      return status;
  }
}

function humanizePromptMode(mode) {
  switch (mode) {
    case "guided":
      return "Guided help keeps the reply simple and step-by-step.";
    case "quick_reply":
      return "Quick reply keeps the answer short and direct.";
    case "handoff":
      return "Handoff mode prepares the device for a live follow-up.";
    default:
      return mode;
  }
}

function humanizeSessionStatus(status) {
  switch (status) {
    case "pending":
      return "Waiting to start";
    case "ready":
      return "Ready to open";
    case "active":
      return "Live now";
    case "reconnecting":
      return "Reconnecting now";
    case "completed":
      return "Completed";
    case "failed":
      return "Needs another try";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

function terminalSessionTitle(status) {
  if (status === "failed") {
    return "This session ended with a problem";
  }

  if (status === "cancelled") {
    return "This session was cancelled";
  }

  return "This session has ended";
}

function terminalSessionNoticeTitle(status) {
  if (status === "failed") {
    return "The session needs another try";
  }

  if (status === "cancelled") {
    return "The session was cancelled";
  }

  return "The session is complete";
}

function buildPlainEnglishFeedItems(syncSnapshot = {}) {
  const items = [];

  if (syncSnapshot.syncStatus) {
    items.push({
      ...createPlainEnglishResult({
        kind: syncSnapshot.syncStatus.kind,
        title: syncSnapshot.syncStatus.title,
        message: syncSnapshot.syncStatus.message,
        nextStep: syncSnapshot.syncStatus.nextStep || "Keep this page open while DeskPilot refreshes.",
        details: []
      }),
      badge: "sync",
      updatedAt: syncSnapshot.lastSyncedAt || "",
      timeCopy: syncSnapshot.lastSyncedAt
        ? `Updated ${syncSnapshot.lastSyncedAt}`
        : "Waiting for the next sync update"
    });
  }

  for (const queueItem of syncSnapshot.queueItems ?? []) {
    const result = queueItemFeedCopy(queueItem);
    items.push({
      ...result,
      badge: "queue",
      updatedAt: queueItem.updatedAt || queueItem.createdAt || "",
      timeCopy: queueItem.closedAt
        ? `Finished ${queueItem.closedAt}`
        : queueItem.updatedAt
          ? `Updated ${queueItem.updatedAt}`
          : "Waiting for the next queue update"
    });
  }

  for (const session of syncSnapshot.sessions ?? []) {
    const result = sessionFeedCopy(session);
    items.push({
      ...result,
      badge: "session",
      updatedAt: session.updatedAt || session.startedAt || "",
      timeCopy: session.endedAt
        ? `Finished ${session.endedAt}`
        : session.lastSignalAt
          ? `Updated ${session.lastSignalAt}`
          : session.startedAt
            ? `Started ${session.startedAt}`
            : "Waiting for the next session update"
    });
  }

  return items.sort((left, right) => (right.updatedAt || "").localeCompare(left.updatedAt || ""));
}

function queueItemFeedCopy(queueItem) {
  switch (queueItem.status) {
    case "queued":
      return createPlainEnglishResult({
        kind: "info",
        title: "Help request is queued",
        message: queueItem.summary || "DeskPilot saved this help request and is waiting to pick it up.",
        nextStep: "Keep this page open while the request moves forward."
      });
    case "claimed":
    case "in_progress":
      return createPlainEnglishResult({
        kind: "success",
        title: "Help request is moving",
        message: queueItem.summary || "DeskPilot is already working through this request.",
        nextStep: "Wait for the next reply or session update."
      });
    case "waiting_on_owner":
      return createPlainEnglishResult({
        kind: "warning",
        title: "Your reply is needed",
        message: queueItem.summary || "DeskPilot is waiting for your next decision before it can continue.",
        nextStep: "Open the related device or prompt and reply when you are ready."
      });
    case "completed":
      return createPlainEnglishResult({
        kind: "success",
        title: "Help request is complete",
        message: queueItem.summary || "DeskPilot finished this request successfully.",
        nextStep: "Review the result or start a new request if you still need help."
      });
    case "failed":
      return technicalIssueCopy({
        source: "queue",
        errorCode: queueItem.errorCode,
        errorMessage: queueItem.errorMessage,
        fallbackTitle: "Help request needs another try",
        fallbackMessage: queueItem.summary || "DeskPilot could not finish this request.",
        fallbackNextStep: "Open the related device and try the request again."
      });
    case "cancelled":
      return createPlainEnglishResult({
        kind: "info",
        title: "Help request was cancelled",
        message: queueItem.summary || "This request is no longer active.",
        nextStep: "Start a new request whenever you are ready."
      });
    default:
      return createPlainEnglishResult({
        kind: "info",
        title: "Help request updated",
        message: queueItem.summary || "DeskPilot recorded a new queue update.",
        nextStep: "Open the request if you need more detail."
      });
  }
}

function sessionFeedCopy(session) {
  switch (session.status) {
    case "pending":
      return createPlainEnglishResult({
        kind: "info",
        title: "Live session is getting ready",
        message: session.previewMessage || "DeskPilot created the session and is preparing the connection.",
        nextStep: "Keep this page open while the live session starts."
      });
    case "ready":
      return createPlainEnglishResult({
        kind: "success",
        title: "Live session is ready",
        message: session.previewMessage || "DeskPilot is ready for you to open the live session.",
        nextStep: "Open the live session when you are ready."
      });
    case "active":
      return createPlainEnglishResult({
        kind: "success",
        title: "Live session is active",
        message: [session.previewMessage || "DeskPilot is connected and watching this session.", sessionRuntimeHealthCopy(session)]
          .filter(Boolean)
          .join(" "),
        nextStep: "Stay with the session or open remote control if you need it."
      });
    case "reconnecting":
      return technicalIssueCopy({
        source: "session",
        errorCode: session.errorCode || "connection_lost",
        errorMessage: session.errorMessage || [session.previewMessage, sessionRuntimeHealthCopy(session)].filter(Boolean).join(" "),
        fallbackTitle: "Connection was lost",
        fallbackMessage: "DeskPilot is trying to restore the live session connection.",
        fallbackNextStep: "Keep this page open while the connection returns."
      });
    case "completed":
      return createPlainEnglishResult({
        kind: "success",
        title: "Live session is complete",
        message: session.previewMessage || "DeskPilot finished this live session successfully.",
        nextStep: "Review what changed or start a new session if you still need help."
      });
    case "failed":
      return technicalIssueCopy({
        source: "session",
        errorCode: session.errorCode,
        errorMessage: session.errorMessage || session.previewMessage,
        fallbackTitle: "Live session needs another try",
        fallbackMessage: session.previewMessage || "DeskPilot could not finish this live session.",
        fallbackNextStep: "Return to the device page and start a fresh session."
      });
    case "cancelled":
      return createPlainEnglishResult({
        kind: "info",
        title: "Live session was cancelled",
        message: session.previewMessage || "DeskPilot closed this live session before it finished.",
        nextStep: "Start a new session whenever you are ready."
      });
    default:
      return createPlainEnglishResult({
        kind: "info",
        title: "Live session updated",
        message: session.previewMessage || "DeskPilot recorded a new live-session update.",
        nextStep: "Open the session if you need more detail."
      });
  }
}

function technicalIssueCopy({
  source,
  errorCode,
  errorMessage,
  fallbackTitle,
  fallbackMessage,
  fallbackNextStep
}) {
  const searchSpace = `${errorCode || ""} ${errorMessage || ""}`.toLowerCase();

  if (
    searchSpace.includes("permission")
    || searchSpace.includes("screen")
    || searchSpace.includes("input")
    || searchSpace.includes("clipboard")
    || searchSpace.includes("microphone")
    || searchSpace.includes("file_browser")
  ) {
    return createPlainEnglishResult({
      kind: "warning",
      title: "Permission is still needed",
      message:
        source === "session"
          ? "DeskPilot could not continue because the device has not granted the needed access yet."
          : "DeskPilot is waiting for the device permission that this request needs.",
      nextStep: "Open the device permissions screen, allow access, and try again."
    });
  }

  if (
    searchSpace.includes("connection")
    || searchSpace.includes("disconnect")
    || searchSpace.includes("offline")
    || searchSpace.includes("timeout")
    || searchSpace.includes("signal")
  ) {
    return createPlainEnglishResult({
      kind: "warning",
      title: "Connection was lost",
      message: "DeskPilot lost contact with the device during this step.",
      nextStep: "Keep the device online, then try again when the connection returns."
    });
  }

  return createPlainEnglishResult({
    kind: "warning",
    title: fallbackTitle,
    message: errorMessage || fallbackMessage,
    nextStep: fallbackNextStep
  });
}

function lastActivityCopy(device) {
  const timestamp = device.lastHeartbeatAt || device.updatedAt;
  return timestamp ? `last activity ${timestamp}` : "waiting for first activity";
}

function sessionTimeCopy(session) {
  if (session.endedAt) {
    return `finished ${session.endedAt}`;
  }

  if (session.startedAt) {
    return `started ${session.startedAt}`;
  }

  if (session.lastSignalAt) {
    return `updated ${session.lastSignalAt}`;
  }

  if (session.updatedAt) {
    return `updated ${session.updatedAt}`;
  }

  return "time not available";
}

function sessionNextActionCopy(session) {
  switch (session.status) {
    case "pending":
      return "Keep this page open while the session gets ready.";
    case "ready":
      return "Open the session when you are ready to continue.";
    case "active":
      return "Open the live session when you are ready.";
    case "reconnecting":
      return "Keep this page open while the connection returns.";
    case "completed":
      return "Review the outcome or start a new session if you still need help.";
    case "failed":
      return "Try again from the device page or send a fresh prompt.";
    case "cancelled":
      return "Start a new session when you are ready.";
    default:
      return "Review this session before taking the next step.";
  }
}

function sessionRuntimeHealthCopy(session) {
  if (session?.status === "reconnecting" || session?.qualityLabel === "recovering") {
    return "DeskPilot is reconnecting before full live control returns.";
  }

  if (session?.captureState === "permission_blocked" || session?.controlState === "permission_blocked") {
    return "The host still needs permission before this live session can fully share or control.";
  }

  if (session?.controlState === "view_only" || session?.captureState === "view_only") {
    return "This session is view-only right now.";
  }

  if (session?.controlState === "keyboard_only") {
    return "Keyboard control is ready, but pointer control is still limited.";
  }

  if (session?.qualityLabel === "balanced") {
    return "Live view and control are both ready.";
  }

  if (session?.qualityLabel === "limited") {
    return "One part of the live view or control path is still limited.";
  }

  return null;
}

function sessionHealthBadge({
  status,
  qualityLabel
}) {
  if (status === "reconnecting" || qualityLabel === "recovering") {
    return "recovering";
  }

  if (qualityLabel === "balanced") {
    return "balanced";
  }

  if (qualityLabel === "limited") {
    return "limited";
  }

  return "live";
}

function remoteControlScreenBannerKind({
  controlState,
  captureState,
  qualityLabel
}) {
  if (
    controlState === "reconnecting"
    || ["permission_blocked", "view_only", "keyboard_only"].includes(controlState)
    || ["permission_blocked", "view_only", "degraded"].includes(captureState)
    || qualityLabel === "limited"
    || qualityLabel === "recovering"
  ) {
    return "warning";
  }

  return "success";
}

function remoteControlScreenBannerTitle({
  controlState,
  captureState,
  fallbackTitle
}) {
  if (controlState === "reconnecting") {
    return "Control screen is reconnecting";
  }

  if (controlState === "view_only" || captureState === "view_only") {
    return "Control screen is view only";
  }

  if (controlState === "keyboard_only") {
    return "Control screen is partly ready";
  }

  if (controlState === "permission_blocked" || captureState === "permission_blocked") {
    return "Control still needs permission";
  }

  if (captureState === "degraded") {
    return "Live view needs another try";
  }

  return fallbackTitle || "Control screen is ready";
}

function remoteControlScreenBannerMessage({
  controlState,
  captureState
}) {
  if (controlState === "reconnecting") {
    return "DeskPilot is restoring the control connection for this session.";
  }

  if (controlState === "view_only" || captureState === "view_only") {
    return "DeskPilot can keep the live view open, but this host is still view-only right now.";
  }

  if (controlState === "keyboard_only") {
    return "DeskPilot can keep the live view open and send keyboard input, but pointer control is still limited on this host.";
  }

  if (controlState === "permission_blocked" || captureState === "permission_blocked") {
    return "DeskPilot still needs host permission before this session can reach full live viewing and control.";
  }

  if (captureState === "degraded") {
    return "DeskPilot opened the control screen, but the live frame path still needs another try.";
  }

  return "DeskPilot can show the live control surface for this session.";
}

function remoteControlScreenNextStep({
  controlState,
  captureState
}) {
  if (controlState === "reconnecting") {
    return "Keep this screen open while the control connection returns.";
  }

  if (controlState === "view_only" || captureState === "view_only") {
    return "Use this screen for live viewing while fuller host control is still unavailable.";
  }

  if (controlState === "keyboard_only") {
    return "Use keyboard control for now or wait for fuller pointer support on this host.";
  }

  if (controlState === "permission_blocked" || captureState === "permission_blocked") {
    return "Open the host permissions view, allow access, and then return to this screen.";
  }

  if (captureState === "degraded") {
    return "Keep this screen open while DeskPilot refreshes the live frame path.";
  }

  return "Use this screen for live control only.";
}

function remoteControlScreenModeCopy(controlState) {
  switch (controlState) {
    case "control_ready":
    case "ready":
      return "Active control is ready on this host.";
    case "keyboard_only":
      return "Keyboard control is ready, but pointer control is limited on this host.";
    case "permission_blocked":
      return "DeskPilot still needs host permission before control can start.";
    case "view_only":
      return "This host is sharing the screen, but control is staying view-only.";
    case "reconnecting":
    case "paused":
      return "Control is paused while the session reconnects.";
    default:
      return "DeskPilot is still checking the control path for this host.";
  }
}

function remoteControlScreenModeBadge(controlState) {
  switch (controlState) {
    case "control_ready":
    case "ready":
      return "control active";
    case "keyboard_only":
      return "keyboard only";
    case "permission_blocked":
      return "needs permission";
    case "view_only":
      return "view only";
    case "reconnecting":
    case "paused":
      return "paused";
    default:
      return "checking";
  }
}

function remoteControlScreenQualityCopy(qualityLabel) {
  switch (qualityLabel) {
    case "balanced":
      return "Live view and control are both ready for a steady remote session.";
    case "limited":
      return "This session is still usable, but one part of the live view or control path is limited.";
    case "recovering":
      return "DeskPilot is reconnecting before it resumes full live control.";
    case "stopped":
      return "This session is no longer live.";
    default:
      return "DeskPilot is still measuring the live session quality.";
  }
}

function remoteControlScreenQualityBadge(qualityLabel) {
  switch (qualityLabel) {
    case "balanced":
      return "balanced";
    case "limited":
      return "limited";
    case "recovering":
      return "recovering";
    case "stopped":
      return "stopped";
    default:
      return "starting";
  }
}

function remoteControlScreenCaptureCopy(captureState) {
  switch (captureState) {
    case "live":
      return "Fresh host frames are flowing to this screen.";
    case "degraded":
      return "DeskPilot is connected, but the live frame path still needs another try.";
    case "permission_blocked":
      return "DeskPilot still needs screen capture permission before live viewing can continue.";
    case "view_only":
      return "This host can stay visible, but fuller native capture is still limited.";
    case "reconnecting":
    case "paused":
      return "Live frames are paused while the session reconnects.";
    case "stopped":
      return "Live frame sharing has stopped for this session.";
    default:
      return "DeskPilot is still checking the live frame path.";
  }
}

function remoteControlScreenCaptureBadge(captureState) {
  switch (captureState) {
    case "live":
      return "live";
    case "degraded":
      return "degraded";
    case "permission_blocked":
      return "needs permission";
    case "view_only":
      return "view only";
    case "reconnecting":
    case "paused":
      return "paused";
    case "stopped":
      return "stopped";
    default:
      return "starting";
  }
}

function humanizeUploadStatus(status) {
  switch (status) {
    case "available":
      return "ready to open";
    case "uploading":
      return "still uploading";
    case "failed":
      return "needs another try";
    case "cancelled":
      return "cancelled";
    default:
      return "waiting to finish";
  }
}

function summarizeUploadName(pathOrRelativePath) {
  const normalized = String(pathOrRelativePath || "").replaceAll("\\", "/");
  const parts = normalized.split("/").filter(Boolean);
  return parts[parts.length - 1] || "saved file";
}

function inferPlatformFromDeviceId(deviceId) {
  if (deviceId?.toLowerCase().includes("win")) {
    return "windows";
  }

  if (deviceId?.toLowerCase().includes("mac")) {
    return "mac";
  }

  return "web";
}

function mapAuthFailure(error) {
  const text = normalizeWebErrorText(error);
  const originalMessage = typeof error === "string" && error.trim().length > 0
    ? error.trim()
    : "DeskPilot could not confirm your account yet.";

  if (matchesWebError(text, ["permission-denied", "permission denied", "not authorized"])) {
    return createPlainEnglishResult({
      kind: "warning",
      title: "Sign-in is missing access",
      message: "DeskPilot could not finish sign-in because the account or permission check was rejected.",
      nextStep: "Check the signed-in account and try again."
    });
  }

  if (matchesWebError(text, ["unavailable", "offline", "network", "timeout", "connection"])) {
    return createPlainEnglishResult({
      kind: "warning",
      title: "Sign-in could not reach DeskPilot",
      message: "DeskPilot lost the connection before sign-in could finish.",
      nextStep: "Keep this device online and try sign-in again."
    });
  }

  return createPlainEnglishResult({
    kind: "warning",
    title: "We could not finish sign-in",
    message: originalMessage,
    nextStep: "Check your account connection and try again."
  });
}

function normalizeWebErrorText(error) {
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

function matchesWebError(text, patterns) {
  return patterns.some((pattern) => text.includes(pattern));
}

function shouldRenderSyncFailurePage(snapshot) {
  return Boolean(
    snapshot?.syncStatus
    && snapshot.syncStatus.kind !== "success"
    && !snapshot.account
    && (snapshot.devices?.length ?? 0) === 0
    && (snapshot.queueItems?.length ?? 0) === 0
    && (snapshot.sessions?.length ?? 0) === 0
  );
}

function renderSyncFailurePage({ syncStatus, viewport = "mobile" }) {
  return renderPageShell({
    eyebrow: "DeskPilot",
    title: syncStatus.title,
    intro: "DeskPilot could not load the latest synced account data.",
    viewport,
    sections: [
      renderNoticeBanner({
        kind: syncStatus.kind === "error" ? "error" : "warning",
        title: syncStatus.title,
        message: syncStatus.message,
        nextStep: syncStatus.nextStep
      })
    ]
  });
}
