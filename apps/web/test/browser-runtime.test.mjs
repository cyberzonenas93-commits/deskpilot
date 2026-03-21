import assert from "node:assert/strict";
import test from "node:test";

import {
  getLiveBrowserRoute,
  readBrowserRuntimeConfig,
  renderBrowserAppDocument,
  renderBrowserRuntimeView
} from "../src/browser-runtime.js";

test("browser runtime config reads required Firebase keys from the window object", () => {
  const config = readBrowserRuntimeConfig({
    __DESKPILOT_RUNTIME__: {
      apiKey: "api-key",
      appId: "app-id",
      authDomain: "deskpilot.firebaseapp.com",
      projectId: "deskpilot-1fad9",
      storageBucket: "deskpilot-1fad9.appspot.com",
      messagingSenderId: "123",
      iceServers: [
        {
          urls: ["stun:stun.example.com:3478"]
        }
      ],
      firestoreEmulatorHost: "127.0.0.1:8080",
      authEmulatorHost: "127.0.0.1:9099",
      useEmulator: true
    }
  });

  assert.equal(config.projectId, "deskpilot-1fad9");
  assert.equal(config.useEmulator, true);
  assert.equal(config.authEmulatorHost, "127.0.0.1:9099");
  assert.deepEqual(config.iceServers, [
    {
      urls: ["stun:stun.example.com:3478"]
    }
  ]);
});

test("browser runtime rejects missing Firebase keys", () => {
  assert.throws(
    () => readBrowserRuntimeConfig({
      __DESKPILOT_RUNTIME__: {
        projectId: "deskpilot-1fad9"
      }
    }),
    /missing Firebase app keys/i
  );
});

test("browser runtime document includes the root mount and scripts", () => {
  const html = renderBrowserAppDocument({
    routeTitle: "DeskPilot",
    routeDescription: "Live runtime"
  });

  assert.match(html, /runtime-config\.js/);
  assert.match(html, /browser-app\.js/);
  assert.match(html, /data-deskpilot-root/);
});

test("signed-out browser runtime shows a real landing and email-first auth form", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_out",
    currentPath: "/signup/",
    authFormState: {
      displayName: "Avery",
      email: "avery@example.com",
      password: "",
      confirmPassword: "",
      successMessage: null
    },
    useEmulator: false
  });

  assert.match(html, /A calm way to guide your computer from anywhere/);
  assert.match(html, /Create account/);
  assert.match(html, /data-input="auth-email"/);
  assert.match(html, /data-action="sign-up-email"/);
  assert.match(html, /Use Google instead/);
});

test("auth error runtime keeps the recovery guidance plain-English", () => {
  const html = renderBrowserRuntimeView({
    authState: "auth_error",
    currentPath: "/login/",
    authFormState: {
      email: "avery@example.com",
      password: "",
      confirmPassword: "",
      displayName: "",
      successMessage: null
    },
    errorMessage: "That email and password do not match a DeskPilot account yet."
  });

  assert.match(html, /Sign-in needs another try/);
  assert.match(html, /That email and password do not match a DeskPilot account yet/);
  assert.match(html, /data-action="sign-in-email"/);
});

test("signed-in browser runtime shows account counts and sign-out controls", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 2,
      activeSessionCount: 1,
      queueDepth: 3
    }
  });

  assert.match(html, /Welcome back, Avery/);
  assert.match(html, /2 devices are currently tied to this account/);
  assert.match(html, />Files</);
  assert.match(html, />Settings</);
  assert.match(html, /data-action="sign-out"/);
});

test("home route guides first-run users to connect a computer when none are linked", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 0,
      activeSessionCount: 0,
      queueDepth: 0
    },
    syncSnapshot: {
      devices: [],
      queueItems: [],
      sessions: [],
      uploads: [],
      syncStatus: {
        kind: "success",
        title: "Account sync is up to date",
        message: "DeskPilot refreshed the account.",
        nextStep: "Stay here while new data arrives."
      }
    }
  });

  assert.match(html, /Now connect your computer/);
  assert.match(html, /Connect your computer/);
  assert.match(html, /Open devices/);
});

test("home route shows a ready-state next step when a device is linked", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 0
    },
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "online",
          lastHeartbeatAt: "2026-03-18T22:31:40.000Z"
        }
      ],
      queueItems: [],
      sessions: [],
      uploads: []
    }
  });

  assert.match(html, /DeskPilot is ready for your first real task/);
  assert.match(html, /Open prompt/);
  assert.match(html, /Open remote control/);
});

test("devices route renders realtime device rows from the sync snapshot", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/devices/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 0
    },
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "online",
          currentSessionId: "session-1",
          lastHeartbeatAt: "2026-03-17T09:00:00.000Z"
        }
      ],
      syncStatus: {
        kind: "success",
        title: "Devices are live",
        message: "DeskPilot refreshed the device list.",
        nextStep: "Open a device when you are ready."
      }
    }
  });

  assert.match(html, /Front Desk Mac/);
  assert.match(html, /Mac • ready now • Live session session-1/);
});

test("remote control route lets the browser start a live session when a ready device is available", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const html = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 1,
        activeSessionCount: 0,
        queueDepth: 0
      },
      remoteControlState: {
        connectionState: "idle",
        isStartingSession: false,
        qualityMode: "balanced",
        requestedDeviceId: null,
        requestedDeviceLabel: null,
        sessionId: null,
        startError: null
      },
      syncSnapshot: {
        devices: [
          {
            deviceId: "device-1",
            label: "Front Desk Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T22:31:40.000Z"
          }
        ],
        queueItems: [],
        sessions: [],
        uploads: []
      }
    });

    assert.match(html, /Remote control is ready to start/);
    assert.match(html, /Start remote control/);
    assert.match(html, /Front Desk Mac/);
  } finally {
    Date.now = originalNow;
  }
});

test("remote control route keeps a calm waiting state while the live session record appears", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const html = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 1,
        activeSessionCount: 0,
        queueDepth: 0
      },
      remoteControlState: {
        connectionState: "connecting",
        isStartingSession: true,
        qualityMode: "balanced",
        requestedDeviceId: "device-1",
        requestedDeviceLabel: "Front Desk Mac",
        sessionId: "session-1",
        startError: null
      },
      syncSnapshot: {
        devices: [
          {
            deviceId: "device-1",
            label: "Front Desk Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T22:31:40.000Z"
          }
        ],
        queueItems: [],
        sessions: [],
        uploads: []
      }
    });

    assert.match(html, /Opening remote control/);
    assert.match(html, /DeskPilot asked Front Desk Mac to open a live control session/);
    assert.match(html, /Starting remote control/);
  } finally {
    Date.now = originalNow;
  }
});

test("remote control route ignores stale online devices and offers the freshest connected host", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const html = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 2,
        activeSessionCount: 0,
        queueDepth: 0
      },
      remoteControlState: {
        connectionState: "idle",
        isStartingSession: false,
        qualityMode: "balanced",
        requestedDeviceId: null,
        requestedDeviceLabel: null,
        sessionId: null,
        startError: null
      },
      syncSnapshot: {
        devices: [
          {
            deviceId: "mac-stale",
            label: "Old Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T13:31:20.270Z",
            updatedAt: "2026-03-18T13:31:20.270Z"
          },
          {
            deviceId: "mac-fresh",
            label: "Current Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T22:31:40.716Z",
            updatedAt: "2026-03-18T22:31:40.716Z"
          }
        ],
        queueItems: [],
        sessions: [],
        uploads: []
      }
    });

    assert.match(html, /Current Mac/);
    assert.doesNotMatch(html, /Start remote control for Old Mac/);
  } finally {
    Date.now = originalNow;
  }
});

test("remote control route ignores a stale active session when the host is no longer connected", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const html = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 2,
        activeSessionCount: 1,
        queueDepth: 0
      },
      remoteControlState: {
        connectionState: "idle",
        isStartingSession: false,
        qualityMode: "balanced",
        requestedDeviceId: null,
        requestedDeviceLabel: null,
        sessionId: null,
        startError: null
      },
      syncSnapshot: {
        devices: [
          {
            deviceId: "mac-stale",
            label: "Old Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T13:31:20.270Z",
            updatedAt: "2026-03-18T13:31:20.270Z"
          },
          {
            deviceId: "mac-fresh",
            label: "Current Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T22:31:40.716Z",
            updatedAt: "2026-03-18T22:31:40.716Z"
          }
        ],
        queueItems: [],
        sessions: [
          {
            sessionId: "session-stale",
            deviceId: "mac-stale",
            status: "active",
            transportHostConnected: false,
            updatedAt: "2026-03-18T22:31:14.495Z"
          }
        ],
        uploads: []
      }
    });

    assert.match(html, /Remote control is ready to start/);
    assert.match(html, /Current Mac/);
    assert.doesNotMatch(html, /session-stale/);
  } finally {
    Date.now = originalNow;
  }
});

test("devices route explains when a linked computer still needs setup", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/devices/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 0
    },
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "needs_attention",
          currentSessionId: null,
          lastHeartbeatAt: "2026-03-17T09:00:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /still needs attention/);
  assert.match(html, /not fully ready for prompting or remote control yet/);
});

test("devices route shows the upload surface and recent saved files", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/devices/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 0
    },
    uploadState: {
      activeDownloadId: null,
      downloadError: null,
      lastDownloadedName: null,
      pendingFileName: "after-fix.png",
      selectedDeviceId: "device-1"
    },
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "online",
          currentSessionId: null,
          lastHeartbeatAt: "2026-03-17T09:00:00.000Z"
        }
      ],
      uploads: [
        {
          uploadId: "upload-1",
          displayName: "after-fix.png",
          deviceId: "device-1",
          path: "accounts/acct-1/uploads/device-1/after-fix.png",
          status: "available",
          contentType: "image/png",
          sizeBytes: 2048,
          updatedAt: "2026-03-17T09:09:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Save a file to this account/);
  assert.match(html, /after-fix\.png/);
  assert.match(html, /Saved file is ready/);
  assert.match(html, /data-action="download-upload"/);
  assert.doesNotMatch(html, /accounts\/acct-1\/uploads\/device-1/);
});

test("devices route shows download recovery guidance without exposing raw paths", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/devices/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 0
    },
    uploadState: {
      activeDownloadId: "upload-1",
      downloadError: "DeskPilot lost the connection while opening this file.",
      lastDownloadedName: null,
      pendingFileName: null,
      selectedDeviceId: "device-1"
    },
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "online",
          currentSessionId: null,
          lastHeartbeatAt: "2026-03-17T09:00:00.000Z"
        }
      ],
      uploads: [
        {
          uploadId: "upload-1",
          displayName: "after-fix.png",
          deviceId: "device-1",
          path: "accounts/acct-1/uploads/device-1/after-fix.png",
          status: "available",
          contentType: "image/png",
          sizeBytes: 2048,
          updatedAt: "2026-03-17T09:09:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /File open needs another try/);
  assert.match(html, /Retry from the saved files list/);
  assert.doesNotMatch(html, /accounts\/acct-1\/uploads\/device-1/);
});

test("prompt route keeps the live composer and latest queue status visible", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const html = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/prompt/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 1,
        activeSessionCount: 0,
        queueDepth: 1
      },
      promptState: {
        selectedDeviceId: "device-1",
        promptMode: "guided",
        promptText: "Check the host connection",
        lastQueueItemId: "queue-1",
        isSubmitting: false,
        submitError: null
      },
      syncSnapshot: {
        devices: [
          {
            deviceId: "device-1",
            label: "Front Desk Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T22:31:40.000Z"
          }
        ],
        queueItems: [
          {
            queueItemId: "queue-1",
            deviceId: "device-1",
            status: "in_progress",
            summary: "DeskPilot is checking the host connection now.",
            updatedAt: "2026-03-17T09:05:00.000Z",
            createdAt: "2026-03-17T09:04:00.000Z"
          }
        ]
      }
    });

    assert.match(html, /Ask for the next step/);
    assert.match(html, /DeskPilot is working/);
    assert.match(html, /Check the host connection/);
  } finally {
    Date.now = originalNow;
  }
});

test("prompt route explains when a linked computer is not ready yet", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/prompt/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 0
    },
    promptState: {
      selectedDeviceId: "device-1",
      promptMode: "guided",
      promptText: "",
      lastQueueItemId: null,
      isSubmitting: false,
      submitError: null
    },
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "needs_attention",
          lastHeartbeatAt: "2026-03-17T09:00:00.000Z"
        }
      ],
      queueItems: []
    }
  });

  assert.match(html, /not ready for prompts yet/);
  assert.match(html, /Finish the setup or reconnect step/);
});

test("feed route keeps plain-English queue updates ahead of raw detail", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/feed/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 1
    },
    syncSnapshot: {
      queueItems: [
        {
          queueItemId: "queue-1",
          deviceId: "device-1",
          status: "completed",
          summary: "DeskPilot confirmed the host is online and saved the next step.",
          updatedAt: "2026-03-17T09:06:00.000Z",
          createdAt: "2026-03-17T09:04:00.000Z"
        }
      ],
      sessions: []
    }
  });

  assert.match(html, /Reply ready/);
  assert.match(html, /DeskPilot confirmed the host is online/);
});

test("feed route shows recent linked files as secondary actions", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/feed/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 1,
      queueDepth: 0
    },
    uploadState: {
      activeDownloadId: null,
      downloadError: null,
      lastDownloadedName: null,
      pendingFileName: null,
      selectedDeviceId: "device-1"
    },
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "online",
          lastHeartbeatAt: "2026-03-17T09:00:00.000Z"
        }
      ],
      queueItems: [],
      sessions: [
        {
          sessionId: "session-1",
          title: "Front Desk Mac help",
          deviceId: "device-1",
          status: "completed",
          previewMessage: "DeskPilot wrapped up the session cleanly.",
          updatedAt: "2026-03-17T09:08:00.000Z"
        }
      ],
      uploads: [
        {
          uploadId: "upload-feed-1",
          displayName: "after-fix.png",
          deviceId: "device-1",
          sessionId: "session-1",
          uploadKind: "artifact",
          path: "accounts/acct-1/artifacts/session-1/after-fix.png",
          status: "available",
          contentType: "image/png",
          sizeBytes: 2048,
          updatedAt: "2026-03-17T09:09:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Recent files stay tied to the work/);
  assert.match(html, /Session artifact • Saved file is ready • Front Desk Mac help/);
  assert.match(html, /data-upload-id="upload-feed-1"/);
  assert.doesNotMatch(html, /accounts\/acct-1\/artifacts\/session-1/);
});

test("files route keeps saved files in their own clear product surface", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/files/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 0
    },
    uploadState: {
      activeDownloadId: null
    },
    syncSnapshot: {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "online"
        }
      ],
      sessions: [
        {
          sessionId: "session-1",
          title: "Remote help"
        }
      ],
      uploads: [
        {
          uploadId: "upload-1",
          displayName: "after-fix.png",
          deviceId: "device-1",
          sessionId: "session-1",
          status: "available",
          updatedAt: "2026-03-17T09:09:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Every saved file in one calm place/);
  assert.match(html, /From Front Desk Mac/);
  assert.match(html, /Remote help/);
});

test("settings route shows friendly profile and preference controls", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/settings/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      displayName: "Avery",
      email: "avery@example.com",
      deviceCount: 1,
      activeSessionCount: 0,
      queueDepth: 0,
      settings: {
        defaultPromptMode: "guided",
        promptTone: "plain_english",
        permissionsNoticeAccepted: true
      }
    },
    settingsFormState: {
      accountLabel: "Support desk",
      defaultPromptMode: "guided",
      displayName: "Avery",
      isDirty: false,
      isSaving: false,
      permissionsNoticeAccepted: true,
      promptTone: "plain_english",
      saveError: null,
      saveSuccess: null
    }
  });

  assert.match(html, /Short, friendly account preferences/);
  assert.match(html, /data-input="settings-display-name"/);
  assert.match(html, /data-action="save-settings"/);
  assert.match(html, /Full permissions stay on by default for the owner/);
});

test("history route renders realtime persisted session rows", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/history/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 1,
      queueDepth: 0
    },
    syncSnapshot: {
      sessions: [
        {
          sessionId: "session-1",
          title: "Front Desk Mac help",
          deviceId: "device-1",
          status: "reconnecting",
          previewMessage: "DeskPilot is restoring the connection.",
          errorMessage: null,
          updatedAt: "2026-03-17T09:07:00.000Z"
        }
      ],
      uploads: []
    }
  });

  assert.match(html, /Front Desk Mac help/);
  assert.match(html, /reconnecting • DeskPilot is restoring the connection/);
});

test("session and remote-control routes stay separate while sharing the same live session", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const syncSnapshot = {
      devices: [
        {
          deviceId: "device-1",
          label: "Front Desk Mac",
          platform: "mac",
          status: "online",
          lastHeartbeatAt: "2026-03-18T22:31:40.000Z",
          updatedAt: "2026-03-18T22:31:40.000Z"
        }
      ],
      sessions: [
        {
          sessionId: "session-1",
          title: "Front Desk Mac help",
          deviceId: "device-1",
          mode: "remote_control",
          status: "active",
          captureState: "live",
          controlState: "control_ready",
          qualityLabel: "balanced",
          previewMessage: "The host is ready for live help.",
          errorMessage: null,
          startedAt: "2026-03-17T09:00:00.000Z",
          lastSignalAt: "2026-03-17T09:08:00.000Z",
          updatedAt: "2026-03-17T09:08:00.000Z",
          transportHostConnected: true
        }
      ]
    };
    const sessionHtml = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/session/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 1,
        activeSessionCount: 1,
        queueDepth: 0
      },
      syncSnapshot
    });
    const controlHtml = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 1,
        activeSessionCount: 1,
        queueDepth: 0
      },
      syncSnapshot
    });

    assert.match(sessionHtml, /Live session is ready/);
    assert.match(sessionHtml, /Open the separate remote-control screen/);
    assert.match(sessionHtml, /Live view and control are both ready/);
    assert.match(controlHtml, /Control screen is ready/);
    assert.match(controlHtml, /Active control is ready on this host/);
    assert.match(controlHtml, /first fresh frame should appear here shortly/i);
    assert.match(controlHtml, /balanced/);
    assert.match(controlHtml, /Use this screen only for control and live viewing/);
  } finally {
    Date.now = originalNow;
  }
});

test("remote-control route keeps degraded view-only sessions plain and readable", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const html = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 1,
        activeSessionCount: 1,
        queueDepth: 0
      },
      syncSnapshot: {
        devices: [
          {
            deviceId: "device-win-1",
            label: "Back Office Windows",
            platform: "windows",
            status: "online",
            lastHeartbeatAt: "2026-03-18T22:31:40.000Z",
            updatedAt: "2026-03-18T22:31:40.000Z"
          }
        ],
        sessions: [
          {
            sessionId: "session-view-1",
            title: "Back Office Windows help",
            deviceId: "device-win-1",
            mode: "remote_control",
            status: "active",
            captureState: "permission_blocked",
            controlState: "view_only",
            qualityLabel: "limited",
            previewMessage: "DeskPilot opened the Windows session, but live capture still needs screen permission.",
            errorMessage: null,
            startedAt: "2026-03-17T09:10:00.000Z",
            lastSignalAt: "2026-03-17T09:11:00.000Z",
            updatedAt: "2026-03-17T09:11:00.000Z",
            transportHostConnected: true
          }
        ]
      }
    });

    assert.match(html, /Control screen is view only|Control still needs permission/);
    assert.match(html, /This host is sharing the screen, but control is staying view-only/);
    assert.match(html, /needs screen capture permission/i);
    assert.doesNotMatch(html, /Session id: .*accounts\//i);
  } finally {
    Date.now = originalNow;
  }
});

test("remote-control route renders live frame meta and the selected quality mode cleanly", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const html = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 1,
        activeSessionCount: 1,
        queueDepth: 0
      },
      syncSnapshot: {
        devices: [
          {
            deviceId: "device-1",
            label: "Front Desk Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T22:31:40.000Z",
            updatedAt: "2026-03-18T22:31:40.000Z"
          }
        ],
        sessions: [
          {
            sessionId: "session-live-1",
            title: "Front Desk Mac live",
            deviceId: "device-1",
            mode: "remote_control",
            status: "active",
            captureState: "live",
            controlState: "control_ready",
            qualityLabel: "high",
            previewMessage: "DeskPilot is keeping the live view moving.",
            errorMessage: null,
            startedAt: "2026-03-18T10:00:00.000Z",
            lastSignalAt: "2026-03-18T10:00:04.000Z",
            updatedAt: "2026-03-18T10:00:04.000Z",
            transportHostConnected: true
          }
        ]
      },
      remoteControlState: {
        connectionState: "live",
        errorMessage: null,
        frameContentType: "image/jpeg",
        frameCount: 2,
        frameDataBase64: "ZmFrZS1mcmFtZQ==",
        inputMessage: null,
        lastPointerMoveAt: 0,
        lastFrameAt: "2026-03-18T10:00:04.000Z",
        qualityMode: "high",
        sessionId: "session-live-1",
        transportProfile: {
          qualityMode: "high",
          frameIntervalMs: 140,
          targetFps: 7,
          imageQuality: 0.82
        }
      }
    });

    assert.match(html, /2 live frames/);
    assert.match(html, /7 fps target/);
    assert.match(html, /data-remote-video/);
    assert.match(html, /data-remote-frame/);
    assert.match(html, /data-input="remote-quality-mode"/);
    assert.match(html, /<option value="high" selected>/);
    assert.doesNotMatch(html, /transport_status|transport_frame/i);
  } finally {
    Date.now = originalNow;
  }
});

test("remote-control route keeps the live video lane quiet and readable when WebRTC is active", () => {
  const originalNow = Date.now;
  Date.now = () => Date.parse("2026-03-18T22:31:45.000Z");

  try {
    const html = renderBrowserRuntimeView({
      authState: "signed_in",
      currentPath: "/remote-control/",
      user: {
        displayName: "Avery"
      },
      account: {
        label: "Support desk",
        deviceCount: 1,
        activeSessionCount: 1,
        queueDepth: 0
      },
      syncSnapshot: {
        devices: [
          {
            deviceId: "device-1",
            label: "Front Desk Mac",
            platform: "mac",
            status: "online",
            lastHeartbeatAt: "2026-03-18T22:31:40.000Z",
            updatedAt: "2026-03-18T22:31:40.000Z"
          }
        ],
        sessions: [
          {
            sessionId: "session-live-video-1",
            title: "Front Desk Mac live",
            deviceId: "device-1",
            mode: "remote_control",
            status: "active",
            captureState: "live",
            controlState: "control_ready",
            qualityLabel: "balanced",
            previewMessage: "DeskPilot is keeping the live view moving.",
            errorMessage: null,
            startedAt: "2026-03-18T10:00:00.000Z",
            lastSignalAt: "2026-03-18T10:00:04.000Z",
            updatedAt: "2026-03-18T10:00:04.000Z",
            transportHostConnected: true
          }
        ]
      },
      remoteControlState: {
        activeTransport: "webrtc",
        connectionState: "live",
        errorMessage: null,
        frameContentType: null,
        frameCount: 0,
        frameDataBase64: null,
        inputMessage: null,
        inputTransport: "webrtc",
        lastPointerMoveAt: 0,
        lastFrameAt: "2026-03-18T10:00:04.000Z",
        mediaState: "connected",
        qualityMode: "balanced",
        requestedTransport: "webrtc",
        sessionId: "session-live-video-1",
        transportProfile: {
          qualityMode: "balanced",
          frameIntervalMs: 280,
          targetFps: 4,
          imageQuality: 0.65
        },
        videoReady: true
      }
    });

    assert.match(html, /WebRTC live video/);
    assert.match(html, /Low-latency transport/);
    assert.match(html, /data-remote-video/);
  } finally {
    Date.now = originalNow;
  }
});

test("session route shows linked saved files without exposing storage paths", () => {
  const html = renderBrowserRuntimeView({
    authState: "signed_in",
    currentPath: "/session/",
    user: {
      displayName: "Avery"
    },
    account: {
      label: "Support desk",
      deviceCount: 1,
      activeSessionCount: 1,
      queueDepth: 0
    },
    uploadState: {
      activeDownloadId: null,
      downloadError: null,
      lastDownloadedName: null,
      pendingFileName: null,
      selectedDeviceId: "device-1"
    },
    syncSnapshot: {
      sessions: [
        {
          sessionId: "session-1",
          title: "Front Desk Mac help",
          deviceId: "device-1",
          mode: "remote_control",
          status: "active",
          previewMessage: "The host is ready for live help.",
          errorMessage: null,
          startedAt: "2026-03-17T09:00:00.000Z",
          lastSignalAt: "2026-03-17T09:08:00.000Z",
          updatedAt: "2026-03-17T09:08:00.000Z"
        }
      ],
      uploads: [
        {
          uploadId: "upload-session-1",
          displayName: "session-note.txt",
          deviceId: "device-1",
          sessionId: "session-1",
          queueItemId: "queue-1",
          uploadKind: "artifact",
          path: "accounts/acct-1/artifacts/session-1/session-note.txt",
          status: "available",
          contentType: "text/plain",
          sizeBytes: 64,
          updatedAt: "2026-03-17T09:09:00.000Z"
        }
      ]
    }
  });

  assert.match(html, /Session files stay attached here/);
  assert.match(html, /Session artifact • Saved file is ready • From request queue-1/);
  assert.match(html, /data-upload-id="upload-session-1"/);
  assert.doesNotMatch(html, /accounts\/acct-1\/artifacts\/session-1/);
});

test("route helper normalizes unknown paths back to home copy", () => {
  const route = getLiveBrowserRoute("/unknown");

  assert.equal(route.id, "home");
  assert.match(route.message, /routed this browser path back to the account home/i);
});
