import { resolveTransportIceServers } from "../../../packages/protocol/src/index.js";
import {
  renderDisclosure,
  renderList,
  renderListRow,
  renderMetricGrid,
  renderNoticeBanner,
  renderPageShell,
  renderPromptCard
} from "../../../packages/ui/src/index.js";

export const liveBrowserRoutes = [
  "/",
  "/login/",
  "/signup/",
  "/forgot-password/",
  "/devices/",
  "/devices/front-desk-mac/",
  "/prompt/",
  "/files/",
  "/feed/",
  "/history/",
  "/session/",
  "/settings/",
  "/remote-control/"
];

export function readBrowserRuntimeConfig(windowObject = globalThis) {
  const runtime = windowObject?.__DESKPILOT_RUNTIME__;

  if (!runtime || typeof runtime !== "object") {
    throw new Error("DeskPilot could not find the browser runtime config.");
  }

  const config = {
    apiKey: readString(runtime.apiKey),
    appId: readString(runtime.appId),
    authDomain: readString(runtime.authDomain),
    authEmulatorHost: readString(runtime.authEmulatorHost),
    firestoreEmulatorHost: readString(runtime.firestoreEmulatorHost),
    iceServers: resolveTransportIceServers({
      rawIceServers: runtime.iceServers
    }),
    messagingSenderId: readString(runtime.messagingSenderId),
    projectId: readString(runtime.projectId),
    signalingOrigin: readString(runtime.signalingOrigin),
    storageEmulatorHost: readString(runtime.storageEmulatorHost),
    storageBucket: readString(runtime.storageBucket),
    useEmulator: runtime.useEmulator === true
  };

  if (!config.projectId || !config.apiKey || !config.appId) {
    throw new Error("DeskPilot browser runtime config is missing Firebase app keys.");
  }

  return config;
}

export function renderBrowserAppDocument({
  routeTitle = "DeskPilot",
  routeDescription = "Live DeskPilot browser workspace"
} = {}) {
  return [
    "<!doctype html>",
    "<html lang=\"en\">",
    "<head>",
    "  <meta charset=\"utf-8\">",
    "  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    "  <meta name=\"theme-color\" content=\"#0b1220\">",
    "  <meta name=\"apple-mobile-web-app-capable\" content=\"yes\">",
    "  <meta name=\"mobile-web-app-capable\" content=\"yes\">",
    "  <meta name=\"apple-mobile-web-app-status-bar-style\" content=\"black-translucent\">",
    "  <meta name=\"apple-mobile-web-app-title\" content=\"DeskPilot\">",
    `  <title>${escapeHtml(routeTitle)}</title>`,
    `  <meta name=\"description\" content=\"${escapeHtml(routeDescription)}\">`,
    "  <link rel=\"manifest\" href=\"/manifest.webmanifest\">",
    "  <link rel=\"icon\" type=\"image/svg+xml\" href=\"/brand/icon.svg\">",
    "  <link rel=\"icon\" type=\"image/png\" sizes=\"32x32\" href=\"/brand/web_32.png\">",
    "  <link rel=\"icon\" type=\"image/png\" sizes=\"192x192\" href=\"/brand/web_192.png\">",
    "  <link rel=\"apple-touch-icon\" sizes=\"180x180\" href=\"/brand/ios_180.png\">",
    "  <script src=\"/runtime-config.js\"></script>",
    "  <script type=\"module\" src=\"/assets/browser-app.js\"></script>",
    "</head>",
    "<body>",
    "  <div data-deskpilot-root></div>",
    "</body>",
    "</html>"
  ].join("\n");
}

export function renderBrowserRuntimeView({
  authState = "loading",
  authFormState = {},
  currentPath = "/",
  account = null,
  promptState = {},
  remoteControlState = {},
  syncSnapshot = null,
  uploadState = {},
  user = null,
  useEmulator = false,
  errorMessage = null,
  busyAction = null,
  settingsFormState = {}
} = {}) {
  const route = getLiveBrowserRoute(currentPath);
  const authMode = resolveAuthRouteMode(currentPath);

  switch (authState) {
    case "signed_out":
      return renderSignedOutWorkspace({
        authMode,
        authFormState,
        useEmulator,
        errorMessage,
        busyAction
      });
    case "auth_error":
      return renderSignedOutWorkspace({
        authMode,
        authFormState,
        useEmulator,
        errorMessage,
        busyAction,
        authState: "auth_error"
      });
    case "signed_in":
      return renderPageShell({
        eyebrow: "DeskPilot",
        title: route.id === "home" ? signedInTitle(user) : route.title,
        intro: route.id === "home"
          ? "Your live DeskPilot browser workspace is open."
          : route.intro,
        sections: [
          renderSyncAwareBanner({
            route,
            syncSnapshot
          }),
          renderAccountSummarySection({
            account,
            user,
            routeLabel: route.navLabel
          }),
          renderNavigationSection(route),
          renderRouteSection(route, syncSnapshot, promptState, uploadState, remoteControlState, settingsFormState),
          renderActionSection({
            eyebrow: "Account access",
            title: "Signed in now",
            message: `DeskPilot is using ${formatSignedInIdentity(user)}.`,
            actions: [
              {
                label: busyAction === "sign_out" ? "Signing out" : "Sign out",
                action: "sign-out",
                secondary: true,
                disabled: busyAction === "sign_out"
              }
            ]
          })
        ]
      });
    case "loading":
    default:
      return renderPageShell({
        eyebrow: "DeskPilot",
        title: "Opening your live DeskPilot workspace",
        intro: "DeskPilot is checking sign-in and loading your account home.",
        sections: [
          renderNoticeBanner({
            kind: "success",
            eyebrow: "Account",
            title: "Loading your account safely",
            message: "DeskPilot is confirming the browser session before it shows devices, prompts, or history.",
            nextStep: "Keep this page open while the first load finishes."
          }),
          renderPromptCard({
            eyebrow: "Current step",
            title: "Preparing the live runtime",
            prompt: "DeskPilot is turning the browser shell into a signed-in workspace for this account.",
            primaryAction: "Loading"
          })
        ]
      });
  }
}

export function getLiveBrowserRoute(pathname = "/") {
  const normalized = normalizePathname(pathname);

  return routeByPath.get(normalized) || {
    id: "home",
    navLabel: "Home",
    title: "DeskPilot",
    intro: "Your live DeskPilot workspace is opening.",
    message: "DeskPilot routed this browser path back to the account home.",
    nextStep: "Use the main navigation links to move through the product."
  };
}

function renderAccountSummarySection({ account, user, routeLabel }) {
  const resolvedAccount = account || {
    label: "DeskPilot account",
    deviceCount: 0,
    activeSessionCount: 0,
    queueDepth: 0
  };

  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Account</p>
        <h2 class="dp-section-head__title">${escapeHtml(resolvedAccount.label || "DeskPilot account")}</h2>
        <p class="dp-section-head__copy">Signed in as ${escapeHtml(formatSignedInIdentity(user))}. ${escapeHtml(routeLabel)} stays in the same calm workspace.</p>
        <p class="dp-support">${escapeHtml(`${resolvedAccount.deviceCount ?? 0} devices are currently tied to this account.`)}</p>
      </div>
      ${renderMetricGrid({
        items: [
          {
            label: "Route",
            value: routeLabel,
            supportingText: "The current screen in your live DeskPilot space."
          },
          {
            label: "Devices",
            value: String(resolvedAccount.deviceCount ?? 0),
            supportingText: "Linked hosts and browsers on this account."
          },
          {
            label: "Sessions",
            value: String(resolvedAccount.activeSessionCount ?? 0),
            supportingText: "Live or reconnecting help sessions."
          },
          {
            label: "Queue",
            value: String(resolvedAccount.queueDepth ?? 0),
            supportingText: "Items still waiting on the next step."
          }
        ]
      })}
    </section>
  `.trim();
}

function renderRouteSection(route, syncSnapshot, promptState, uploadState, remoteControlState, settingsFormState) {
  if (route.id === "home") {
    return renderHomeRouteSection(syncSnapshot);
  }

  if (route.id === "devices") {
    return renderDevicesRouteSection(syncSnapshot, uploadState);
  }

  if (route.id === "prompt") {
    return renderPromptRouteSection(syncSnapshot, promptState);
  }

  if (route.id === "files") {
    return renderFilesRouteSection(syncSnapshot, uploadState);
  }

  if (route.id === "feed") {
    return renderFeedRouteSection(syncSnapshot, uploadState);
  }

  if (route.id === "history") {
    return renderHistoryRouteSection(syncSnapshot);
  }

  if (route.id === "session") {
    return renderSessionRouteSection(syncSnapshot, uploadState);
  }

  if (route.id === "settings") {
    return renderSettingsRouteSection(syncSnapshot, settingsFormState);
  }

  if (route.id === "remote-control") {
    return renderRemoteControlRouteSection(syncSnapshot, remoteControlState);
  }

  return [
    renderPromptCard({
      eyebrow: route.navLabel,
      title: route.id === "home" ? "What comes next" : route.title,
      prompt: route.id === "home"
        ? "Devices, prompts, feed, and history are being moved into this live browser runtime in the next bounded slices."
        : route.routeHint,
      primaryAction: route.primaryActionLabel || "Stay here"
    })
  ].join("");
}

function renderSignedOutWorkspace({
  authMode,
  authFormState,
  useEmulator,
  errorMessage,
  busyAction,
  authState = "signed_out"
}) {
  const titleByMode = {
    signup: "A calm way to guide your computer from anywhere",
    login: "Welcome back to your DeskPilot workspace",
    forgot: "Reset your password without losing your place"
  };
  const introByMode = {
    signup: "Create your account, connect your computer, and keep prompts, sessions, and files together in one calm place.",
    login: "Sign in to pick up your devices, prompt history, remote sessions, and saved files right where you left them.",
    forgot: "We will keep this short. Enter your email and DeskPilot will send a reset link so you can get back in."
  };
  const primaryActionLabel = authMode === "login"
    ? "Log in"
    : authMode === "forgot"
      ? "Send reset link"
      : "Create account";

  return renderPageShell({
    eyebrow: "DeskPilot",
    title: titleByMode[authMode],
    intro: introByMode[authMode],
    viewport: "wide",
    sections: [
      authState === "auth_error" || errorMessage
        ? renderNoticeBanner({
            kind: "warning",
            eyebrow: "Account",
            title: authState === "auth_error" ? "Sign-in needs another try" : "Check those details and try again",
            message: errorMessage || "DeskPilot could not finish the account step yet.",
            nextStep: "Review the details below, then try again."
          })
        : "",
      authFormState?.successMessage
        ? renderNoticeBanner({
            kind: "success",
            eyebrow: "Account",
            title: "Check your inbox",
            message: authFormState.successMessage,
            nextStep: "Return here after the reset step, then log back in."
          })
        : renderNoticeBanner({
            kind: "success",
            eyebrow: "What DeskPilot does",
            title: "Prompt first, remote control only when you need it",
            message: "DeskPilot keeps the simple things simple: clear prompts, plain-English replies, and a separate live control screen when hands-on help is needed.",
            nextStep: "Start with an account. You can connect your computer right after."
          }),
      renderPromptCard({
        eyebrow: "Start here",
        title: "A powerful system that looks simple",
        prompt: "Your devices, sessions, and saved work stay tied to one account, so you always know where to begin and what to do next.",
        primaryAction: authMode === "login" ? "Create account instead" : "Create account",
        primaryHref: authMode === "login" ? "/signup/" : "/signup/",
        secondaryAction: authMode === "forgot" ? "Back to log in" : "Log in",
        secondaryHref: authMode === "forgot" ? "/login/" : "/login/"
      }),
      renderLandingHighlights(),
      renderAuthCard({
        authMode,
        authFormState,
        busyAction,
        primaryActionLabel,
        useEmulator
      }),
      renderPromptCard({
        eyebrow: "What happens next",
        title: "1. Make your account. 2. Link your computer. 3. Ask for the next step.",
        prompt: "DeskPilot guides the first setup, keeps permission steps visible, and then stays quietly ready for prompting, files, and remote help.",
        primaryAction: "See the sign up flow",
        primaryHref: "/signup/",
        secondaryAction: "Use password reset",
        secondaryHref: "/forgot-password/"
      })
    ]
  });
}

function renderDevicesRouteSection(syncSnapshot, uploadState) {
  const devices = syncSnapshot?.devices ?? [];
  const readyDevice = findReadyDevice(devices);
  const needsAttentionDevice = findNeedsAttentionDevice(devices);

  if (devices.length === 0) {
    return renderNoticeBanner({
      kind: syncSnapshot?.syncStatus?.kind === "warning" || syncSnapshot?.syncStatus?.kind === "error" ? "warning" : "success",
      eyebrow: "Devices",
      title: "No computers are linked yet",
      message: "DeskPilot is ready to listen, but this account still needs its first connected computer.",
      nextStep: "Open the DeskPilot desktop app on your computer, sign in there, and keep this page open."
    });
  }

  return `
    ${!readyDevice && needsAttentionDevice
      ? renderNoticeBanner({
          kind: "warning",
          eyebrow: "Devices",
          title: `${needsAttentionDevice.label || "This computer"} still needs attention`,
          message: "DeskPilot can see the computer, but it is not fully ready for prompting or remote control yet.",
          nextStep: "Open the desktop app on that computer and finish the remaining setup or reconnect step."
        })
      : ""}
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Devices</p>
        <h2 class="dp-section-head__title">Every device, one calm list</h2>
        <p class="dp-section-head__copy">Each row keeps one clear status and one next action. Remote control still lives on its own screen.</p>
      </div>
      ${renderList({
        rows: devices.map((device) =>
          renderListRow({
            label: device.label || device.deviceId,
            supportingText: [
              humanizePlatform(device.platform),
              humanizeDeviceStatus(device.status),
              device.currentSessionId ? `Live session ${device.currentSessionId}` : null,
              device.lastHeartbeatAt ? `Heartbeat ${device.lastHeartbeatAt}` : "Waiting for the next heartbeat."
            ]
              .filter(Boolean)
              .join(" • "),
            badge: device.status
          })
        )
      })}
    </section>
    ${renderUploadSection(syncSnapshot, uploadState)}
  `.trim();
}

function renderHomeRouteSection(syncSnapshot) {
  const onboarding = deriveHomeOnboardingState(syncSnapshot);

  return [
    renderNoticeBanner({
      kind: onboarding.kind,
      eyebrow: "First run",
      title: onboarding.title,
      message: onboarding.message,
      nextStep: onboarding.nextStep
    }),
    `
      <section class="dp-card">
        <div class="dp-section-head">
          <p class="dp-eyebrow">Getting started</p>
          <h2 class="dp-section-head__title">A short path from sign-in to “ready”</h2>
          <p class="dp-section-head__copy">DeskPilot keeps the first setup visible and calm, so you always know what is done, what still needs attention, and what comes next.</p>
        </div>
        ${renderList({
          rows: onboarding.steps.map((step) =>
            renderListRow({
              label: step.label,
              supportingText: step.supportingText,
              badge: step.badge
            })
          )
        })}
      </section>
    `.trim(),
    renderPromptCard({
      eyebrow: "Next move",
      title: onboarding.ctaTitle,
      prompt: onboarding.ctaMessage,
      primaryAction: onboarding.primaryActionLabel,
      primaryHref: onboarding.primaryHref,
      secondaryAction: onboarding.secondaryActionLabel,
      secondaryHref: onboarding.secondaryHref
    })
  ].join("");
}

function renderLandingHighlights() {
  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Why people use DeskPilot</p>
        <h2 class="dp-section-head__title">Clear help, not a noisy dashboard</h2>
        <p class="dp-section-head__copy">Everything stays built around the next thing you need to do, whether you are checking a host, asking for help, or stepping into live control.</p>
      </div>
      ${renderMetricGrid({
        items: [
          {
            label: "Prompt first",
            value: "Plain English",
            supportingText: "Ask a short question and get a readable answer before you open any deeper detail."
          },
          {
            label: "Control second",
            value: "Separate screen",
            supportingText: "Remote control stays on its own quiet surface so it never competes with prompting."
          },
          {
            label: "Account sync",
            value: "One place",
            supportingText: "Devices, history, files, and sessions stay attached to the same account."
          },
          {
            label: "First run",
            value: "Guided",
            supportingText: "DeskPilot explains how to connect your computer and what to expect next."
          }
        ]
      })}
    </section>
  `.trim();
}

function deriveHomeOnboardingState(syncSnapshot) {
  const devices = syncSnapshot?.devices ?? [];
  const connectedDevice = devices.find((device) =>
    ["online", "ready", "active", "reconnecting"].includes(device.status)
  ) || null;
  const needsAttentionDevice = devices.find((device) =>
    ["needs_attention", "connecting", "retrying", "offline"].includes(device.status)
  ) || null;

  if (!devices.length) {
    return {
      kind: "success",
      title: "You are signed in. Now connect your computer.",
      message: "The account is ready, but no computer is linked yet.",
      nextStep: "Open the DeskPilot desktop app on the computer you want to help from, sign in there, and leave it running.",
      ctaTitle: "Connect your first computer",
      ctaMessage: "Once a host signs in, this home screen will update on its own. You can keep this page open while you finish that step.",
      primaryActionLabel: "Open devices",
      primaryHref: "/devices/",
      secondaryActionLabel: "Open prompt",
      secondaryHref: "/prompt/",
      steps: [
        {
          label: "Account created",
          supportingText: "Your DeskPilot account is open and ready to hold devices, prompts, files, and history.",
          badge: "done"
        },
        {
          label: "Connect your computer",
          supportingText: "Sign in on the DeskPilot desktop app to link the computer you want available for prompting and remote control.",
          badge: "next"
        },
        {
          label: "Ask for the first step",
          supportingText: "After one device is linked, you can send a plain-English prompt or open remote control when needed.",
          badge: "later"
        }
      ]
    };
  }

  if (!connectedDevice && needsAttentionDevice) {
    return {
      kind: "warning",
      title: `${needsAttentionDevice.label || "Your device"} still needs one more setup step`,
      message: "DeskPilot can see the device, but it is not fully ready yet.",
      nextStep: "Open the desktop app on that computer and finish the remaining permission or reconnect step.",
      ctaTitle: "Finish setup on your computer",
      ctaMessage: "The web app will stay in sync while the desktop app finishes permissions, reconnecting, or host readiness.",
      primaryActionLabel: "Open devices",
      primaryHref: "/devices/",
      secondaryActionLabel: "View history",
      secondaryHref: "/history/",
      steps: [
        {
          label: "Account created",
          supportingText: "Your account is ready and already linked to a computer.",
          badge: "done"
        },
        {
          label: "Device finishing setup",
          supportingText: `${needsAttentionDevice.label || "This device"} is currently ${humanizeDeviceStatus(needsAttentionDevice.status).toLowerCase()}.`,
          badge: "next"
        },
        {
          label: "Prompt or remote control",
          supportingText: "DeskPilot will keep prompting and remote control separate once the device is fully ready.",
          badge: "later"
        }
      ]
    };
  }

  return {
    kind: "success",
    title: "DeskPilot is ready for your first real task",
    message: connectedDevice
      ? `${connectedDevice.label || "Your device"} is linked and can stay available for prompting, file work, and remote help.`
      : "Your account now has a linked device ready for the next step.",
    nextStep: "Start with a short prompt, then use remote control only when hands-on help is actually needed.",
    ctaTitle: "Choose how you want to start",
    ctaMessage: "Prompting is usually the calmest first move. Remote control stays ready on its own separate screen when you need to take over directly.",
    primaryActionLabel: "Open prompt",
    primaryHref: "/prompt/",
    secondaryActionLabel: "Open remote control",
    secondaryHref: "/remote-control/",
    steps: [
      {
        label: "Account created",
        supportingText: "Your DeskPilot account is open and synced.",
        badge: "done"
      },
      {
        label: "Computer connected",
        supportingText: connectedDevice
          ? `${connectedDevice.label || "Your device"} is ${humanizeDeviceStatus(connectedDevice.status).toLowerCase()}.`
          : "At least one linked computer is ready now.",
        badge: "done"
      },
      {
        label: "First live action",
        supportingText: "Send a short prompt first, or step into the dedicated remote-control screen if the task needs direct control.",
        badge: "next"
      }
    ]
  };
}

function renderPromptRouteSection(syncSnapshot, promptState) {
  const devices = syncSnapshot?.devices ?? [];
  const selectedDeviceId = resolveSelectedDeviceId(devices, promptState.selectedDeviceId);
  const selectedDevice = devices.find((device) => device.deviceId === selectedDeviceId) || null;
  const latestQueueItem = findLatestPromptQueueItem(syncSnapshot, promptState.lastQueueItemId, selectedDeviceId);

  if (!selectedDevice) {
    return renderNoticeBanner({
      kind: devices.length ? "warning" : "success",
      eyebrow: "Prompt",
      title: devices.length ? "Your computer is linked, but not ready yet" : "Link a computer before you send the first prompt",
      message: devices.length
        ? "DeskPilot found a linked computer, but it still needs to finish setup before it can receive live prompt work."
        : "DeskPilot needs at least one linked computer before it can send a live prompt from the browser.",
      nextStep: devices.length
        ? "Open the devices screen, finish setup on that computer, then return here."
        : "Open the devices screen after the desktop app signs in, then come back here."
    });
  }

  if (!isDeviceReadyForPrompt(selectedDevice)) {
    return renderNoticeBanner({
      kind: "warning",
      eyebrow: "Prompt",
      title: `${selectedDevice.label || "This computer"} is not ready for prompts yet`,
      message: `${selectedDevice.label || "This computer"} is currently ${humanizeDeviceStatus(selectedDevice.status).toLowerCase()}.`,
      nextStep: "Finish the setup or reconnect step on the desktop app, then try the prompt again."
    });
  }

  return [
    renderPromptComposerCard({
      devices,
      selectedDeviceId,
      promptState
    }),
    renderPromptStatusBanner({
      latestQueueItem,
      promptState
    }),
    latestQueueItem
      ? renderDisclosure({
          eyebrow: "More detail",
          title: "Prompt detail",
          summary: "DeskPilot keeps the short next step first. Open this only if you need ids or timestamps.",
          details: [
            `Queue item: ${latestQueueItem.queueItemId}`,
            `Status: ${latestQueueItem.status}`,
            `Updated: ${latestQueueItem.updatedAt || latestQueueItem.createdAt}`,
            latestQueueItem.errorMessage ? `Problem: ${latestQueueItem.errorMessage}` : null
          ].filter(Boolean)
        })
      : ""
  ].join("");
}

function renderUploadSection(syncSnapshot, uploadState) {
  const devices = syncSnapshot?.devices ?? [];
  const selectedDeviceId = resolveSelectedDeviceId(devices, uploadState.selectedDeviceId);
  const recentUploads = (syncSnapshot?.uploads ?? [])
    .filter((upload) => upload.deviceId === selectedDeviceId)
    .slice(0, 3);

  return [
    renderUploadComposerCard({
      devices,
      selectedDeviceId,
      uploadState
    }),
    renderUploadStatusBanner({
      uploadState
    }),
    recentUploads.length
      ? renderList({
          rows: recentUploads.map((upload) =>
            renderSavedFileRow({
              upload,
              uploadState,
              supportingText: [
                upload.uploadKind === "artifact" ? "Session artifact" : "Device upload",
                humanizeUploadStatus(upload.status),
                upload.sessionId ? `Linked session ${upload.sessionId}` : "Saved for this device"
              ]
                .filter(Boolean)
                .join(" • ")
            })
          )
        })
      : ""
  ].join("");
}

function renderFeedRouteSection(syncSnapshot, uploadState) {
  const items = buildFeedItems(syncSnapshot);
  const recentUploads = getRecentUploads(syncSnapshot);
  const sections = [];

  if (items.length === 0 && recentUploads.length === 0) {
    return renderNoticeBanner({
      kind: "success",
      eyebrow: "Feed",
      title: "Activity will appear here",
      message: "DeskPilot will keep short queue and session updates here once live work starts.",
      nextStep: "Send a prompt or start a session when you want the first update."
    });
  }

  if (items.length > 0) {
    sections.push(`
      <section class="dp-card">
        <div class="dp-section-head">
          <p class="dp-eyebrow">Feed</p>
          <h2 class="dp-section-head__title">Short updates stay easy to follow</h2>
          <p class="dp-section-head__copy">The short answer comes first, so the feed still feels like a conversation instead of a log wall.</p>
        </div>
        ${renderList({
          rows: items.map((item) =>
            renderListRow({
              label: item.title,
              supportingText: item.message,
              badge: item.badge,
              meta: item.meta
            })
          )
        })}
      </section>
    `.trim());
  }

  if (recentUploads.length > 0) {
    sections.push(
      `
        <section class="dp-card">
          <div class="dp-section-head">
            <p class="dp-eyebrow">Saved files</p>
            <h2 class="dp-section-head__title">Recent files stay tied to the work</h2>
            <p class="dp-section-head__copy">Keep the plain-English updates above first. Open a file only when you need the actual screenshot, export, or note.</p>
          </div>
          ${renderList({
            rows: recentUploads.map((upload) =>
              renderSavedFileRow({
                upload,
                uploadState,
                supportingText: buildFeedUploadSupport(syncSnapshot, upload)
              })
            )
          })}
        </section>
      `.trim()
    );
  }

  return sections.join("");
}

function renderFilesRouteSection(syncSnapshot, uploadState) {
  const uploads = [...(syncSnapshot?.uploads ?? [])]
    .sort((left, right) =>
      String(right.updatedAt || right.createdAt || "").localeCompare(String(left.updatedAt || left.createdAt || ""))
    );

  if (!uploads.length) {
    return renderNoticeBanner({
      kind: "success",
      eyebrow: "Files",
      title: "No saved files yet",
      message: "Screenshots, exports, and uploads will appear here once work starts saving files to your account.",
      nextStep: "Upload a file from a device or finish a task that creates an artifact."
    });
  }

  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Files</p>
        <h2 class="dp-section-head__title">Every saved file in one calm place</h2>
        <p class="dp-section-head__copy">Files stay attached to the work they came from, but you can still open them here without digging through devices or session detail first.</p>
      </div>
      ${renderList({
        rows: uploads.map((upload) =>
          renderSavedFileRow({
            upload,
            uploadState,
            supportingText: [
              upload.deviceId ? `From ${findDeviceLabel(syncSnapshot, upload.deviceId) || upload.deviceId}` : null,
              upload.sessionId ? `Session ${findSessionLabel(syncSnapshot, upload.sessionId) || upload.sessionId}` : null,
              humanizeUploadStatus(upload.status)
            ]
              .filter(Boolean)
              .join(" • ")
          })
        )
      })}
    </section>
  `.trim();
}

function renderHistoryRouteSection(syncSnapshot) {
  const sessions = syncSnapshot?.sessions ?? [];

  if (sessions.length === 0) {
    return renderNoticeBanner({
      kind: "success",
      eyebrow: "History",
      title: "No session history yet",
      message: "History will fill in naturally after the first prompt turns into a live help session.",
      nextStep: "Start with a prompt when you want the first history entry to appear."
    });
  }

  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">History</p>
        <h2 class="dp-section-head__title">Recent support stays easy to scan</h2>
        <p class="dp-section-head__copy">The newest session summary comes first. Technical detail stays secondary.</p>
      </div>
      ${renderList({
        rows: sessions.map((session) =>
          renderListRow({
            label: session.title || `Session ${session.sessionId}`,
            supportingText: [
              humanizeSessionStatus(session.status),
              session.previewMessage,
              sessionRuntimeHealthSummary(session),
              session.deviceId ? `Device ${session.deviceId}` : null,
              session.errorMessage || null,
              sessionUploadSummary(syncSnapshot, session.sessionId)
            ]
              .filter(Boolean)
              .join(" • "),
            badge: session.status,
            meta: session.updatedAt || session.startedAt || ""
          })
        )
      })}
    </section>
  `.trim();
}

function renderSessionRouteSection(syncSnapshot, uploadState) {
  const session = pickFeaturedSession(syncSnapshot);

  if (!session) {
    return renderNoticeBanner({
      kind: "success",
      eyebrow: "Session",
      title: "Nothing is live yet",
      message: "This screen stays ready for a live help session, but nothing active is attached right now.",
      nextStep: "Start with a prompt, or open history if you want to review earlier work."
    });
  }

  const sessionUploads = getSessionUploads(syncSnapshot, session.sessionId);

  return [
    renderNoticeBanner({
      kind: session.status === "failed" ? "warning" : "success",
      eyebrow: "Session",
      title: humanizeSessionBannerTitle(session.status),
      message: session.previewMessage,
      nextStep: sessionNextStep(session)
    }),
    `
      <section class="dp-card">
        <div class="dp-section-head">
          <p class="dp-eyebrow">Session</p>
          <h2 class="dp-section-head__title">${escapeHtml(session.title || `Session ${session.sessionId}`)}</h2>
          <p class="dp-section-head__copy">This screen keeps the session summary clean. Remote control stays on its own dedicated surface.</p>
        </div>
        ${renderList({
          rows: [
            renderListRow({
              label: session.title || `Session ${session.sessionId}`,
              supportingText: [
                humanizeSessionStatus(session.status),
                sessionRuntimeHealthSummary(session),
                session.deviceId ? `Device ${session.deviceId}` : null,
                session.errorMessage || null
              ]
                .filter(Boolean)
                .join(" • "),
              badge: session.status,
              meta: session.updatedAt || session.startedAt || ""
            }),
            renderListRow({
              label: "Remote control",
              supportingText: "Open the separate remote-control screen when you need the live control surface.",
              badge: "separate",
              href: "/remote-control/"
            })
          ]
        })}
      </section>
    `.trim(),
    renderDisclosure({
      eyebrow: "More detail",
      title: "Session detail",
      summary: "Keep the short state above. Open this only if you need ids or reconnect context.",
      details: [
        `Session id: ${session.sessionId}`,
        `Mode: ${session.mode}`,
        `Device id: ${session.deviceId}`,
        `Capture state: ${session.captureState || "not reported yet"}`,
        `Control state: ${session.controlState || "not reported yet"}`,
        `Session quality: ${session.qualityLabel || "not reported yet"}`,
        session.startedAt ? `Started: ${session.startedAt}` : null,
        session.lastSignalAt ? `Last signal: ${session.lastSignalAt}` : null
      ].filter(Boolean)
    }),
    sessionUploads.length
      ? `
          <section class="dp-card">
            <div class="dp-section-head">
              <p class="dp-eyebrow">Saved files</p>
              <h2 class="dp-section-head__title">Session files stay attached here</h2>
              <p class="dp-section-head__copy">DeskPilot keeps screenshots, notes, and exports tied to the live session without taking over the main session summary.</p>
            </div>
            ${renderList({
              rows: sessionUploads.map((upload) =>
                renderSavedFileRow({
                  upload,
                  uploadState,
                  supportingText: [
                    upload.uploadKind === "artifact" ? "Session artifact" : "Session upload",
                    humanizeUploadStatus(upload.status),
                    upload.queueItemId ? `From request ${upload.queueItemId}` : "Saved during this session"
                  ]
                    .filter(Boolean)
                    .join(" • ")
                })
              )
            })}
          </section>
        `.trim()
      : ""
  ].join("");
}

function renderRemoteControlRouteSection(syncSnapshot, remoteControlState) {
  const session = pickRemoteControlSession(syncSnapshot, remoteControlState?.sessionId);
  const devices = syncSnapshot?.devices ?? [];
  const readyDevice = findReadyDevice(devices);
  const pendingDeviceLabel = remoteControlState?.requestedDeviceLabel
    || devices.find((device) => device.deviceId === remoteControlState?.requestedDeviceId)?.label
    || readyDevice?.label
    || "this computer";

  if (!session) {
    return [
      remoteControlState?.startError
        ? renderNoticeBanner({
            kind: "warning",
            eyebrow: "Remote control",
            title: "Remote control needs another try",
            message: remoteControlState.startError,
            nextStep: "Keep this page open, then try starting the live session again."
          })
        : renderNoticeBanner({
            kind: remoteControlState?.isStartingSession || remoteControlState?.sessionId
              ? "success"
              : readyDevice
                ? "success"
                : devices.length
                  ? "warning"
                  : "success",
            eyebrow: "Remote control",
            title: remoteControlState?.isStartingSession || remoteControlState?.sessionId
              ? "Opening remote control"
              : readyDevice
                ? "Remote control is ready to start"
                : "Remote control is not ready",
            message: remoteControlState?.isStartingSession || remoteControlState?.sessionId
              ? `DeskPilot asked ${pendingDeviceLabel} to open a live control session.`
              : readyDevice
                ? `${readyDevice.label || readyDevice.deviceId} is online and ready when you need live control.`
                : devices.length
                  ? "DeskPilot can see a linked computer, but it still needs one more setup or reconnect step before live control can start."
                  : "DeskPilot could not find a linked computer for live control yet.",
            nextStep: remoteControlState?.isStartingSession || remoteControlState?.sessionId
              ? "Keep this screen open while the live session appears and the viewer attaches."
              : readyDevice
                ? "Start the live session from here. Prompting stays on its own separate screen."
                : devices.length
                  ? "Open the desktop app on that computer, finish setup, then return here."
                  : "Sign in on the DeskPilot desktop app on your computer, then return here."
          }),
      renderActionSection({
        eyebrow: "Next step",
        title: remoteControlState?.isStartingSession || remoteControlState?.sessionId
          ? "Waiting for the live session"
          : readyDevice
            ? `Start remote control for ${readyDevice.label || readyDevice.deviceId}`
            : "Get a computer ready first",
        message: remoteControlState?.isStartingSession || remoteControlState?.sessionId
          ? "DeskPilot will attach this screen as soon as the host publishes the live session."
          : readyDevice
            ? "DeskPilot will create the live session first, then bring this separate control screen online."
            : devices.length
              ? "Remote control will stay here, but the desktop app needs to finish setup before this screen can attach."
              : "Link a computer from the DeskPilot desktop app first, then return here to start live control.",
        actions: readyDevice
          ? [
              {
                label: remoteControlState?.isStartingSession ? "Starting remote control" : "Start remote control",
                action: "start-remote-control",
                disabled: remoteControlState?.isStartingSession === true
              },
              {
                label: "Open prompt",
                href: "/prompt/",
                secondary: true
              }
            ]
          : [
              {
                label: "Open devices",
                href: "/devices/"
              },
              {
                label: "Open history",
                href: "/history/",
                secondary: true
              }
            ]
      })
    ].join("");
  }

  return [
    renderNoticeBanner({
      kind: remoteControlBannerKind(session),
      eyebrow: "Remote control",
      title: remoteControlBannerTitle(session),
      message: session.previewMessage || remoteControlBannerMessage(session),
      nextStep: remoteControlNextStep(session)
    }),
    `
      <section class="dp-card">
        <div class="dp-section-head">
          <p class="dp-eyebrow">Remote control</p>
          <h2 class="dp-section-head__title">Control stays quiet while the session stays live</h2>
          <p class="dp-section-head__copy">This screen keeps the chrome light so the host view stays primary.</p>
        </div>
        ${renderList({
          rows: [
            renderListRow({
              label: session.title || `Session ${session.sessionId}`,
              supportingText: `Control stays tied to ${session.deviceId}. Prompting and history stay on their own screens.`,
              badge: session.status,
              meta: session.updatedAt || session.startedAt || ""
            }),
            renderListRow({
              label: "Control mode",
              supportingText: remoteControlModeCopy(session),
              badge: remoteControlModeBadge(session)
            }),
            renderListRow({
              label: "Session quality",
              supportingText: remoteControlQualityCopy(session),
              badge: remoteControlQualityBadge(session)
            }),
            renderListRow({
              label: "Live view",
              supportingText: remoteControlCaptureCopy(session, remoteControlState),
              badge: remoteControlCaptureBadge(session)
            })
          ]
        })}
      </section>
    `.trim(),
    renderLiveViewerCard({
      session,
      remoteControlState
    }),
    renderDisclosure({
      eyebrow: "More detail",
      title: "Control detail",
      summary: "Remote control stays intentionally quiet by default.",
      details: [
        `Session id: ${session.sessionId}`,
        `Device id: ${session.deviceId}`,
        `State: ${session.status}`,
        `Control mode: ${session.controlState || "not reported yet"}`,
        `Capture state: ${session.captureState || "not reported yet"}`,
        `Session quality: ${session.qualityLabel || "not reported yet"}`
      ]
    })
  ].join("");
}

function renderSettingsRouteSection(syncSnapshot, settingsFormState) {
  const account = syncSnapshot?.account || null;
  const form = settingsFormState || {};

  return [
    form.saveError
      ? renderNoticeBanner({
          kind: "warning",
          eyebrow: "Settings",
          title: "Settings need another try",
          message: form.saveError,
          nextStep: "Keep this page open, then try saving again."
        })
      : "",
    form.saveSuccess
      ? renderNoticeBanner({
          kind: "success",
          eyebrow: "Settings",
          title: "Settings saved",
          message: form.saveSuccess,
          nextStep: "DeskPilot will keep using these preferences across this account."
        })
      : "",
    `
      <section class="dp-card">
        <div class="dp-section-head">
          <p class="dp-eyebrow">Settings</p>
          <h2 class="dp-section-head__title">Short, friendly account preferences</h2>
          <p class="dp-section-head__copy">Keep this simple: who you are, what to call this workspace, and how DeskPilot should reply by default.</p>
        </div>
        <label class="dp-field">
          <span class="dp-field__label">Your name</span>
          <input class="dp-input" data-input="settings-display-name" type="text" value="${escapeAttribute(form.displayName || account?.displayName || "")}" />
        </label>
        <label class="dp-field">
          <span class="dp-field__label">Workspace name</span>
          <input class="dp-input" data-input="settings-account-label" type="text" value="${escapeAttribute(form.accountLabel || account?.label || "")}" />
        </label>
        <label class="dp-field">
          <span class="dp-field__label">Default reply style</span>
          <select class="dp-select" data-input="settings-prompt-mode">
            ${["guided", "quick_reply", "handoff"].map((entryMode) => `
              <option value="${entryMode}" ${entryMode === (form.defaultPromptMode || account?.settings?.defaultPromptMode || "guided") ? "selected" : ""}>
                ${escapeHtml(humanizePromptMode(entryMode))}
              </option>
            `).join("")}
          </select>
        </label>
        <label class="dp-field">
          <span class="dp-field__label">Reply tone</span>
          <select class="dp-select" data-input="settings-prompt-tone">
            ${[
              ["plain_english", "Plain English"],
              ["concise", "Short and direct"],
              ["warm", "Warm and reassuring"]
            ].map(([value, label]) => `
              <option value="${value}" ${value === (form.promptTone || account?.settings?.promptTone || "plain_english") ? "selected" : ""}>
                ${escapeHtml(label)}
              </option>
            `).join("")}
          </select>
        </label>
        <label class="dp-field">
          <span class="dp-field__label">Owner notice</span>
          <input class="dp-input" type="text" value="Full permissions stay on by default for the owner." disabled />
        </label>
        <label class="dp-field">
          <span class="dp-field__label">Keep the full-permissions notice visible</span>
          <select class="dp-select" data-input="settings-permissions-notice">
            <option value="true" ${(form.permissionsNoticeAccepted ?? account?.settings?.permissionsNoticeAccepted ?? true) ? "selected" : ""}>Visible</option>
            <option value="false" ${!(form.permissionsNoticeAccepted ?? account?.settings?.permissionsNoticeAccepted ?? true) ? "selected" : ""}>Hide after setup</option>
          </select>
        </label>
        <div class="dp-actions">
          <button class="dp-button" type="button" data-action="save-settings" ${form.isSaving ? "disabled" : ""}>${escapeHtml(form.isSaving ? "Saving settings" : "Save settings")}</button>
        </div>
      </section>
    `.trim(),
    `
      <section class="dp-card">
        <div class="dp-section-head">
          <p class="dp-eyebrow">Account summary</p>
          <h2 class="dp-section-head__title">A calm summary of this account</h2>
          <p class="dp-section-head__copy">This is just the plain-English version of what DeskPilot already knows.</p>
        </div>
        ${renderMetricGrid({
          items: [
            {
              label: "Email",
              value: account?.email || "Not shown",
              supportingText: "The email tied to the signed-in account."
            },
            {
              label: "Devices",
              value: String(account?.deviceCount ?? 0),
              supportingText: "Linked computers in this workspace."
            },
            {
              label: "Sessions",
              value: String(account?.activeSessionCount ?? 0),
              supportingText: "Live or reconnecting help sessions."
            },
            {
              label: "Queue",
              value: String(account?.queueDepth ?? 0),
              supportingText: "Prompts still waiting on the next step."
            }
          ]
        })}
      </section>
    `.trim()
  ].join("");
}

function renderLiveViewerCard({
  session,
  remoteControlState
}) {
  return `
    <section class="dp-card" data-remote-viewer-shell tabindex="0">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Live view</p>
        <h2 class="dp-section-head__title">Live remote screen</h2>
        <p class="dp-section-head__copy" data-remote-viewer-copy>${escapeHtml(remoteViewerCopy(session, remoteControlState))}</p>
      </div>
      <label class="dp-field">
        <span class="dp-field__label">Quality mode</span>
        <select class="dp-select" data-input="remote-quality-mode">
          ${["low", "balanced", "high"].map((entryMode) => `
            <option value="${entryMode}" ${entryMode === (remoteControlState.qualityMode || session?.qualityLabel || "balanced") ? "selected" : ""}>
              ${escapeHtml(humanizeRemoteQualityMode(entryMode))}
            </option>
          `).join("")}
        </select>
      </label>
      <div class="dp-surface" data-remote-frame-wrap>
        <div class="dp-surface__body">
          <video
            class="dp-viewer__video"
            data-remote-video
            autoplay
            muted
            playsinline
            style="display: ${remoteControlState.videoReady ? "block" : "none"};"
          ></video>
          <img
            class="dp-viewer__frame"
            data-remote-frame
            alt="DeskPilot live remote frame"
            style="display: ${remoteControlState.videoReady ? "none" : remoteControlState.frameCount > 0 ? "block" : "none"};"
          />
          <div
            class="dp-viewer__placeholder"
            data-remote-placeholder
            style="display: ${remoteControlState.videoReady || remoteControlState.frameCount > 0 ? "none" : "block"};"
          >
            ${escapeHtml(remoteViewerPlaceholderCopy(session, remoteControlState))}
          </div>
        </div>
      </div>
      <p class="dp-support" style="margin-top: 10px;" data-remote-frame-meta>${escapeHtml(remoteViewerMetaCopy(remoteControlState))}</p>
      <p class="dp-support" data-remote-input-meta>${escapeHtml(remoteInputMetaCopy(session, remoteControlState))}</p>
    </section>
  `.trim();
}

function renderNavigationSection(route) {
  return `
    <nav class="dp-nav" aria-label="DeskPilot sections">
      ${liveNavigationRoutes.filter((entry) => entry.showInNav !== false).map((entry) => `
        <a
          class="dp-nav__link ${entry.navLabel === route.navLabel ? "dp-nav__link--active" : ""}"
          href="${escapeAttribute(entry.path)}"
        >${escapeHtml(entry.title)}</a>
      `).join("")}
    </nav>
  `.trim();
}

function renderPromptComposerCard({ devices, selectedDeviceId, promptState }) {
  const promptValue = promptState.promptText || "";
  const mode = promptState.promptMode || "guided";

  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Prompt</p>
        <h2 class="dp-section-head__title">Ask for the next step</h2>
        <p class="dp-section-head__copy">This should feel closer to a calm conversation than a work queue. Lead with the next thing you want done.</p>
      </div>
      <label class="dp-field">
        <span class="dp-field__label">Target device</span>
        <select class="dp-select" data-input="selected-device">
          ${devices.map((device) => `
            <option value="${escapeAttribute(device.deviceId)}" ${device.deviceId === selectedDeviceId ? "selected" : ""}>
              ${escapeHtml(device.label || device.deviceId)}
            </option>
          `).join("")}
        </select>
      </label>
      <label class="dp-field">
        <span class="dp-field__label">Reply style</span>
        <select class="dp-select" data-input="prompt-mode">
          ${["guided", "quick_reply", "handoff"].map((entryMode) => `
            <option value="${entryMode}" ${entryMode === mode ? "selected" : ""}>${escapeHtml(humanizePromptMode(entryMode))}</option>
          `).join("")}
        </select>
      </label>
      <label class="dp-field">
        <span class="dp-field__label">Your prompt</span>
        <textarea
          class="dp-textarea"
          data-input="prompt-text"
          rows="5"
          placeholder="Example: Check whether the host is still online and tell me the next step."
        >${escapeHtml(promptValue)}</textarea>
      </label>
      <p class="dp-support">Short requests work best here. Details can come later in the expandable notes.</p>
      <div class="dp-actions">
        <button class="dp-button" type="button" data-action="submit-prompt" ${promptState.isSubmitting ? "disabled" : ""}>
          ${escapeHtml(promptState.isSubmitting ? "Sending prompt" : "Send prompt")}
        </button>
      </div>
    </section>
  `.trim();
}

function renderUploadComposerCard({ devices, selectedDeviceId, uploadState }) {
  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Uploads</p>
        <h2 class="dp-section-head__title">Save a file to this account</h2>
        <p class="dp-section-head__copy">Files stay inside the owner-safe path and surface later as calm secondary actions for the selected device.</p>
      </div>
      <label class="dp-field">
        <span class="dp-field__label">Target device</span>
        <select class="dp-select" data-input="upload-device">
          ${devices.map((device) => `
            <option value="${escapeAttribute(device.deviceId)}" ${device.deviceId === selectedDeviceId ? "selected" : ""}>
              ${escapeHtml(device.label || device.deviceId)}
            </option>
          `).join("")}
        </select>
      </label>
      <label class="dp-field">
        <span class="dp-field__label">Choose file</span>
        <input
          class="dp-file"
          data-input="upload-file"
          type="file"
        />
      </label>
      <p class="dp-support">
        ${escapeHtml(uploadState.pendingFileName || "No file selected yet.")}
      </p>
      <div class="dp-actions">
        <button class="dp-button" type="button" data-action="submit-upload" ${uploadState.isUploading ? "disabled" : ""}>
          ${escapeHtml(uploadState.isUploading ? "Uploading file" : "Upload file")}
        </button>
      </div>
    </section>
  `.trim();
}

function renderPromptStatusBanner({ latestQueueItem, promptState }) {
  if (promptState.submitError) {
    return renderNoticeBanner({
      kind: "warning",
      eyebrow: "Prompt",
      title: "Prompt needs another try",
      message: promptState.submitError,
      nextStep: "Adjust the prompt or retry in a moment."
    });
  }

  if (!latestQueueItem) {
    return renderNoticeBanner({
      kind: "success",
      eyebrow: "Prompt",
      title: "Ready when you are",
      message: "DeskPilot will save the prompt into the owner queue and keep progress visible in this browser session.",
      nextStep: "Choose a device, write the request, and send it when you are ready."
    });
  }

  return renderNoticeBanner({
    kind: latestQueueItem.status === "failed" ? "warning" : "success",
    eyebrow: "Prompt",
    title: humanizeQueueStatus(latestQueueItem.status),
    message: latestQueueItem.summary,
    nextStep: latestQueueItem.status === "completed"
      ? "Open the feed for the short answer, or ask another question."
      : latestQueueItem.status === "failed"
        ? "Retry the prompt or check the host connection."
        : "Keep this page open while DeskPilot updates the request."
  });
}

function renderUploadStatusBanner({ uploadState }) {
  if (uploadState.downloadError) {
    return renderNoticeBanner({
      kind: "warning",
      eyebrow: "Downloads",
      title: "File open needs another try",
      message: uploadState.downloadError,
      nextStep: "Retry from the saved files list after the browser is back online."
    });
  }

  if (uploadState.lastDownloadedName) {
    return renderNoticeBanner({
      kind: "success",
      eyebrow: "Downloads",
      title: "Saved file is ready to open",
      message: `${uploadState.lastDownloadedName} opened from the owner-safe path.`,
      nextStep: "Use your browser download or preview controls if the file opens in a new tab."
    });
  }

  if (uploadState.uploadError) {
    return renderNoticeBanner({
      kind: "warning",
      eyebrow: "Uploads",
      title: "Upload needs another try",
      message: uploadState.uploadError,
      nextStep: "Pick the file again or retry in a moment."
    });
  }

  if (uploadState.lastUploadedName) {
    return renderNoticeBanner({
      kind: "success",
      eyebrow: "Uploads",
      title: "File upload is complete",
      message: `${uploadState.lastUploadedName} is now saved to the owner account path.`,
      nextStep: "The saved file metadata will stay visible on this device screen."
    });
  }

  return renderNoticeBanner({
    kind: "success",
    eyebrow: "Uploads",
    title: "Owner-safe upload path is ready",
    message: "Choose a file when you want to save it into the owner account path for this device.",
    nextStep: "DeskPilot will keep the file binary and metadata tied to the signed-in account."
  });
}

function renderSavedFileRow({
  upload,
  uploadState,
  supportingText
}) {
  const isResolvingDownload = uploadState.activeDownloadId === upload.uploadId;
  const canDownload = upload.status === "available";
  const actionLabel = isResolvingDownload
    ? "Preparing file"
    : canDownload
      ? "Open file"
      : "Waiting on upload";

  return `
    <article class="dp-card dp-row">
      <span class="dp-badge">${escapeHtml(upload.status || "saved")}</span>
      <strong>${escapeHtml(upload.displayName || upload.uploadId)}</strong>
      ${(upload.updatedAt || upload.createdAt) ? `<p class="dp-row__meta">${escapeHtml(upload.updatedAt || upload.createdAt)}</p>` : ""}
      <p class="dp-support">${escapeHtml(supportingText || [
        humanizeUploadStatus(upload.status),
        upload.contentType || null,
        upload.sizeBytes ? `${upload.sizeBytes} bytes` : null
      ].filter(Boolean).join(" • "))}</p>
      <div class="dp-actions">
        <button
          class="dp-button dp-button--secondary"
          type="button"
          data-action="download-upload"
          data-upload-id="${escapeAttribute(upload.uploadId)}"
          ${canDownload ? "" : "disabled"}
          ${isResolvingDownload ? "disabled" : ""}
        >${escapeHtml(actionLabel)}</button>
      </div>
    </article>
  `.trim();
}

function renderActionSection({ eyebrow, title, message, actions }) {
  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">${escapeHtml(eyebrow)}</p>
        <h2 class="dp-section-head__title">${escapeHtml(title)}</h2>
        <p class="dp-section-head__copy">${escapeHtml(message)}</p>
      </div>
      <div class="dp-actions">
        ${actions.map(renderActionButton).join("")}
      </div>
    </section>
  `.trim();
}

function renderAuthCard({
  authMode,
  authFormState,
  busyAction,
  primaryActionLabel,
  useEmulator
}) {
  const modeNavigation = [
    {
      href: "/signup/",
      label: "Create account",
      active: authMode === "signup"
    },
    {
      href: "/login/",
      label: "Log in",
      active: authMode === "login"
    },
    {
      href: "/forgot-password/",
      label: "Reset password",
      active: authMode === "forgot"
    }
  ];

  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Account access</p>
        <h2 class="dp-section-head__title">${escapeHtml(primaryActionLabel)}</h2>
        <p class="dp-section-head__copy">${escapeHtml(authMode === "forgot"
          ? "Use the same email tied to your DeskPilot account."
          : authMode === "login"
            ? "Log in to open your DeskPilot home."
            : "Create the account you will use across web and desktop.")}</p>
      </div>
      <nav class="dp-nav" aria-label="Account access">
        ${modeNavigation.map((entry) => `
          <a class="dp-nav__link ${entry.active ? "dp-nav__link--active" : ""}" href="${escapeAttribute(entry.href)}">${escapeHtml(entry.label)}</a>
        `).join("")}
      </nav>
      ${authMode === "signup"
        ? `
          <label class="dp-field">
            <span class="dp-field__label">Your name</span>
            <input class="dp-input" data-input="auth-name" type="text" placeholder="A name people will recognise" value="${escapeAttribute(authFormState?.displayName || "")}" />
          </label>
        `
        : ""}
      <label class="dp-field">
        <span class="dp-field__label">Email</span>
        <input class="dp-input" data-input="auth-email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${escapeAttribute(authFormState?.email || "")}" />
      </label>
      ${authMode !== "forgot"
        ? `
          <label class="dp-field">
            <span class="dp-field__label">Password</span>
            <input class="dp-input" data-input="auth-password" type="password" autocomplete="${authMode === "signup" ? "new-password" : "current-password"}" placeholder="${escapeAttribute(authMode === "signup" ? "At least 6 characters" : "Your password")}" value="${escapeAttribute(authFormState?.password || "")}" />
          </label>
        `
        : ""}
      ${authMode === "signup"
        ? `
          <label class="dp-field">
            <span class="dp-field__label">Confirm password</span>
            <input class="dp-input" data-input="auth-confirm-password" type="password" autocomplete="new-password" placeholder="Re-enter your password" value="${escapeAttribute(authFormState?.confirmPassword || "")}" />
          </label>
        `
        : ""}
      <p class="dp-support">${escapeHtml(resolveAuthSupportCopy(authMode, useEmulator))}</p>
      <div class="dp-actions">
        <button
          class="dp-button"
          type="button"
          data-action="${escapeAttribute(resolvePrimaryAuthAction(authMode))}"
          ${busyAction === resolveBusyAuthAction(authMode) ? "disabled" : ""}
        >${escapeHtml(resolvePrimaryAuthLabel(authMode, busyAction, useEmulator))}</button>
        <button
          class="dp-button dp-button--secondary"
          type="button"
          data-action="sign-in"
          ${busyAction === "sign_in" ? "disabled" : ""}
        >${escapeHtml(useEmulator ? "Use local quick sign-in" : "Use Google instead")}</button>
      </div>
    </section>
  `.trim();
}

function renderSyncAwareBanner({ route, syncSnapshot }) {
  const syncStatus = syncSnapshot?.syncStatus;

  if (syncStatus && (syncStatus.kind === "warning" || syncStatus.kind === "error")) {
    return renderNoticeBanner({
      kind: syncStatus.kind === "error" ? "error" : "warning",
      eyebrow: route.navLabel,
      title: syncStatus.title,
      message: syncStatus.message,
      nextStep: syncStatus.nextStep || route.nextStep
    });
  }

  return renderNoticeBanner({
    kind: "success",
    eyebrow: route.id === "home" ? "Account" : route.navLabel,
    title: route.id === "home" ? "Browser sign-in is live" : `${route.title} is opening from the live runtime`,
    message: route.id === "home"
      ? "DeskPilot is using your real browser session and account bootstrap instead of a static preview shell."
      : route.message,
    nextStep: route.nextStep
  });
}

function buildFeedItems(syncSnapshot) {
  const queueItems = syncSnapshot?.queueItems ?? [];
  const sessions = syncSnapshot?.sessions ?? [];
  const queueFeed = queueItems.map((queueItem) => ({
    title: feedTitleForQueueItem(queueItem),
    message: queueItem.summary,
    badge: queueItem.status,
    meta: [queueItem.updatedAt || queueItem.createdAt, queueItem.deviceId].filter(Boolean).join(" • ")
  }));
  const sessionFeed = sessions.map((session) => ({
    title: session.title || `Session ${session.sessionId}`,
    message: session.previewMessage,
    badge: session.status,
    meta: [session.updatedAt || session.startedAt, session.deviceId].filter(Boolean).join(" • ")
  }));

  return [...queueFeed, ...sessionFeed]
    .sort((left, right) => String(right.meta || "").localeCompare(String(left.meta || "")))
    .slice(0, 8);
}

export function pickFeaturedSession(syncSnapshot) {
  const sessions = syncSnapshot?.sessions ?? [];
  return sessions.find((session) => ["active", "reconnecting", "ready", "pending"].includes(session.status))
    || sessions[0]
    || null;
}

export function pickRemoteControlSession(syncSnapshot, requestedSessionId = null) {
  const sessions = syncSnapshot?.sessions ?? [];
  const devices = syncSnapshot?.devices ?? [];

  if (requestedSessionId) {
    const requestedSession = sessions.find((session) => session.sessionId === requestedSessionId);

    if (requestedSession && !isStaleRemoteControlSession(requestedSession, devices)) {
      return requestedSession;
    }
  }

  return sessions.find((session) =>
    ["active", "reconnecting", "ready", "pending"].includes(session.status)
    && !isStaleRemoteControlSession(session, devices)
  ) || null;
}

function findLatestPromptQueueItem(syncSnapshot, lastQueueItemId, selectedDeviceId) {
  const queueItems = syncSnapshot?.queueItems ?? [];

  if (lastQueueItemId) {
    return queueItems.find((item) => item.queueItemId === lastQueueItemId) || null;
  }

  return queueItems.find((item) => item.deviceId === selectedDeviceId) || null;
}

function findReadyDevice(devices) {
  return sortDevicesForActiveUse(
    devices.filter((device) => isDeviceReadyForPrompt(device))
  )[0] || null;
}

function findNeedsAttentionDevice(devices) {
  return devices.find((device) => !isDeviceReadyForPrompt(device)) || null;
}

function isDeviceReadyForPrompt(device) {
  return Boolean(
    device
    && ["online", "ready", "active", "reconnecting"].includes(device.status)
    && !isLikelyStaleBrowserDevice(device)
  );
}

function resolveSelectedDeviceId(devices, selectedDeviceId) {
  if (selectedDeviceId && devices.some((device) => device.deviceId === selectedDeviceId)) {
    return selectedDeviceId;
  }

  return sortDevicesForActiveUse(devices)[0]?.deviceId || null;
}

function sortDevicesForActiveUse(devices) {
  return [...devices].sort((left, right) =>
    getDeviceActivityTimestamp(right).localeCompare(getDeviceActivityTimestamp(left))
  );
}

function isLikelyStaleBrowserDevice(device, now = Date.now(), staleAfterMs = 2 * 60 * 1000) {
  const lastHeartbeatAt = Date.parse(device?.lastHeartbeatAt || "");

  if (!Number.isFinite(lastHeartbeatAt)) {
    return false;
  }

  return now - lastHeartbeatAt >= staleAfterMs;
}

function getDeviceActivityTimestamp(device) {
  return String(device?.lastHeartbeatAt || device?.updatedAt || device?.createdAt || "");
}

function isStaleRemoteControlSession(session, devices) {
  if (!session) {
    return true;
  }

  if (session.transportHostConnected === true) {
    return false;
  }

  const device = devices.find((entry) => entry.deviceId === session.deviceId) || null;

  if (!device) {
    return true;
  }

  return isLikelyStaleBrowserDevice(device);
}

function feedTitleForQueueItem(queueItem) {
  switch (queueItem.status) {
    case "completed":
      return "Reply ready";
    case "failed":
      return "Prompt needs another try";
    case "in_progress":
      return "DeskPilot is working";
    case "claimed":
      return "DeskPilot picked up your prompt";
    default:
      return "Prompt saved";
  }
}

function renderActionButton({ label, action = null, href = null, secondary = false, disabled = false }) {
  if (href) {
    return `
      <a
        class="${secondary ? "dp-button dp-button--secondary" : "dp-button"}"
        href="${escapeAttribute(href)}"
      >${escapeHtml(label)}</a>
    `.trim();
  }

  return `
    <button
      class="${secondary ? "dp-button dp-button--secondary" : "dp-button"}"
      type="button"
      data-action="${escapeAttribute(action)}"
      ${disabled ? "disabled" : ""}
    >${escapeHtml(label)}</button>
  `.trim();
}

function signedInTitle(user) {
  const identity = formatSignedInIdentity(user);
  return identity ? `Welcome back, ${identity}` : "Welcome back";
}

function formatSignedInIdentity(user) {
  if (!user) {
    return "this account";
  }

  if (user.isAnonymous) {
    return "your local emulator account";
  }

  return user.displayName || user.email || "this account";
}

function humanizePlatform(platform) {
  switch (platform) {
    case "mac":
      return "Mac";
    case "windows":
      return "Windows";
    default:
      return "Web";
  }
}

function humanizeDeviceStatus(status) {
  switch (status) {
    case "online":
      return "ready now";
    case "connecting":
      return "reconnecting";
    case "needs_attention":
      return "needs attention";
    default:
      return "offline";
  }
}

function humanizePromptMode(mode) {
  switch (mode) {
    case "quick_reply":
      return "Quick reply";
    case "handoff":
      return "Handoff";
    default:
      return "Guided";
  }
}

function humanizeQueueStatus(status) {
  switch (status) {
    case "completed":
      return "Reply ready";
    case "failed":
      return "Prompt needs another try";
    case "claimed":
      return "DeskPilot picked up your prompt";
    case "in_progress":
      return "DeskPilot is working";
    case "waiting_on_owner":
      return "DeskPilot is waiting on you";
    default:
      return "Prompt saved";
  }
}

function humanizeUploadStatus(status) {
  switch (status) {
    case "available":
      return "Saved file is ready";
    case "uploading":
      return "Upload is in progress";
    case "failed":
      return "Upload needs another try";
    default:
      return "Saved file update";
  }
}

function humanizeSessionStatus(status) {
  switch (status) {
    case "active":
      return "live now";
    case "reconnecting":
      return "reconnecting";
    case "ready":
      return "ready";
    case "pending":
      return "getting ready";
    case "completed":
      return "completed";
    case "failed":
      return "needs another try";
    default:
      return "cancelled";
  }
}

function humanizeSessionBannerTitle(status) {
  switch (status) {
    case "active":
      return "Live session is ready";
    case "reconnecting":
      return "Session is reconnecting";
    case "completed":
      return "Session is complete";
    case "failed":
      return "Session needs another try";
    default:
      return "Session update";
  }
}

function sessionNextStep(session) {
  if (session.status === "reconnecting") {
    return "Keep this screen open while DeskPilot reconnects.";
  }

  if (session.status === "completed") {
    return "Return to history when you are ready to review another session.";
  }

  if (session.status === "failed") {
    return "Retry the session from the device or prompt screen.";
  }

  return "Open remote control only when you need the dedicated control surface.";
}

function sessionRuntimeHealthSummary(session) {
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

function remoteControlBannerKind(session) {
  if (
    session.status === "reconnecting"
    || ["permission_blocked", "view_only"].includes(session.captureState)
    || ["permission_blocked", "view_only", "keyboard_only"].includes(session.controlState)
    || session.qualityLabel === "limited"
  ) {
    return "warning";
  }

  return "success";
}

function remoteControlBannerTitle(session) {
  if (session.status === "reconnecting") {
    return "Control screen is reconnecting";
  }

  if (session.controlState === "view_only" || session.captureState === "view_only") {
    return "Control screen is view only";
  }

  if (session.controlState === "keyboard_only") {
    return "Control screen is partly ready";
  }

  if (session.captureState === "permission_blocked" || session.controlState === "permission_blocked") {
    return "Control still needs permission";
  }

  if (session.captureState === "degraded") {
    return "Live view needs another try";
  }

  return "Control screen is ready";
}

function remoteControlBannerMessage(session) {
  if (session.status === "reconnecting") {
    return "DeskPilot is reconnecting the live control path for this host.";
  }

  if (session.controlState === "view_only" || session.captureState === "view_only") {
    return "DeskPilot opened the live view, but this host is still view-only right now.";
  }

  if (session.controlState === "keyboard_only") {
    return "DeskPilot can show live frames and keyboard control, but pointer control is still limited on this host.";
  }

  if (session.captureState === "permission_blocked" || session.controlState === "permission_blocked") {
    return "DeskPilot still needs host permission before this session can reach full live viewing and control.";
  }

  if (session.captureState === "degraded") {
    return "DeskPilot opened the control screen, but the live frame path still needs another try.";
  }

  return "DeskPilot can show the live control surface for this session.";
}

function remoteControlNextStep(session) {
  if (session.status === "reconnecting") {
    return "Keep this screen open while the control path reconnects.";
  }

  if (session.controlState === "view_only" || session.captureState === "view_only") {
    return "Use this screen for live viewing while fuller host control is still unavailable.";
  }

  if (session.controlState === "keyboard_only") {
    return "Use keyboard control for now or wait for fuller pointer support on this host.";
  }

  if (session.captureState === "permission_blocked" || session.controlState === "permission_blocked") {
    return "Open the host permissions view, allow access, and then return to this screen.";
  }

  if (session.captureState === "degraded") {
    return "Keep this screen open while DeskPilot refreshes the live frame path.";
  }

  return "Use this screen only for control and live viewing.";
}

function remoteControlModeCopy(session) {
  switch (session.controlState) {
    case "control_ready":
      return "Active control is ready on this host.";
    case "keyboard_only":
      return "Keyboard control is ready, but pointer control is limited on this host.";
    case "permission_blocked":
      return "DeskPilot still needs host permission before control can start.";
    case "view_only":
      return "This host is sharing the screen, but control is staying view-only.";
    case "paused":
      return "Control is paused while the session reconnects.";
    default:
      return "DeskPilot is still checking the control path for this host.";
  }
}

function remoteControlModeBadge(session) {
  switch (session.controlState) {
    case "control_ready":
      return "control active";
    case "keyboard_only":
      return "keyboard only";
    case "permission_blocked":
      return "needs permission";
    case "view_only":
      return "view only";
    case "paused":
      return "paused";
    default:
      return "checking";
  }
}

function remoteControlQualityCopy(session) {
  switch (session.qualityLabel) {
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

function remoteControlQualityBadge(session) {
  switch (session.qualityLabel) {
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

function remoteControlCaptureCopy(session, remoteControlState) {
  if (remoteControlState?.videoReady) {
    return "Fresh host frames are flowing to this screen.";
  }

  if ((remoteControlState?.frameCount || 0) > 0) {
    return "DeskPilot has started receiving live frames on the fallback path for this session.";
  }

  switch (session.captureState) {
    case "live":
      return "DeskPilot is connected to the host, and the first fresh frame should appear here shortly.";
    case "degraded":
      return "DeskPilot is connected, but the live frame path still needs another try.";
    case "starting":
      return "DeskPilot is connected and waiting for the first fresh host frame.";
    case "permission_blocked":
      return "DeskPilot still needs screen capture permission before live viewing can continue.";
    case "view_only":
      return "This host can stay visible, but fuller native capture is still limited.";
    case "paused":
      return "Live frames are paused while the session reconnects.";
    case "stopped":
      return "Live frame sharing has stopped for this session.";
    default:
      return "DeskPilot is still checking the live frame path.";
  }
}

function remoteViewerCopy(session, remoteControlState) {
  if (remoteControlState.connectionState === "live" && remoteControlState.frameCount > 0) {
    return "DeskPilot is drawing the live host view here while keeping prompting and history on their own screens.";
  }

  if (remoteControlState.connectionState === "reconnecting" || session?.status === "reconnecting") {
    return "DeskPilot is reconnecting the live viewer now. Keep this screen open while the host settles.";
  }

  if (remoteControlState.connectionState === "error") {
    return remoteControlState.errorMessage || "DeskPilot could not open the live viewer just yet.";
  }

  return "DeskPilot will connect the live viewer here as soon as the host transport is ready.";
}

function remoteViewerPlaceholderCopy(session, remoteControlState) {
  if (remoteControlState.connectionState === "live") {
    return "Waiting for the first live frame.";
  }

  if (remoteControlState.connectionState === "reconnecting" || session?.status === "reconnecting") {
    return "The host is reconnecting. Fresh frames will return here when the transport settles.";
  }

  if (remoteControlState.connectionState === "error") {
    return remoteControlState.errorMessage || "DeskPilot could not open the live viewer.";
  }

  if (session?.captureState === "permission_blocked") {
    return "Live viewing still needs screen capture permission on the host.";
  }

  return "DeskPilot is preparing the live viewer.";
}

function remoteViewerMetaCopy(remoteControlState) {
  const parts = [
    remoteControlState.videoReady
      ? "WebRTC live video"
      : remoteControlState.frameCount > 0
        ? `${remoteControlState.frameCount} live frame${remoteControlState.frameCount === 1 ? "" : "s"}`
        : "No live frames yet",
    remoteControlState.activeTransport === "webrtc"
      ? "Low-latency transport"
      : remoteControlState.requestedTransport === "webrtc"
        ? "WebSocket fallback"
        : null,
    remoteControlState.lastFrameAt ? `Last frame ${remoteControlState.lastFrameAt}` : null,
    remoteControlState.transportProfile?.targetFps ? `${remoteControlState.transportProfile.targetFps} fps target` : null
  ].filter(Boolean);

  return parts.join(" • ");
}

function humanizeRemoteQualityMode(qualityMode) {
  switch (qualityMode) {
    case "low":
      return "Low data use";
    case "high":
      return "Higher detail";
    case "balanced":
    default:
      return "Balanced";
  }
}

function remoteInputMetaCopy(session, remoteControlState) {
  if (remoteControlState.inputMessage) {
    return remoteControlState.inputMessage;
  }

  if (session?.status === "reconnecting") {
    return "Control is paused while the live session reconnects.";
  }

  if (session?.controlState === "permission_blocked") {
    return "This host still needs input permission before live control can continue.";
  }

  if (session?.controlState === "view_only") {
    return "This host is sharing the screen, but control is staying view only.";
  }

  if (session?.controlState === "keyboard_only") {
    return "Keyboard control is ready here, while pointer control is still limited on this host.";
  }

  return "Tap or click the live view to keep keyboard control on this screen.";
}

function remoteControlCaptureBadge(session) {
  switch (session.captureState) {
    case "live":
      return "live";
    case "degraded":
      return "degraded";
    case "permission_blocked":
      return "needs permission";
    case "view_only":
      return "view only";
    case "paused":
      return "paused";
    case "stopped":
      return "stopped";
    default:
      return "starting";
  }
}

function sessionUploadSummary(syncSnapshot, sessionId) {
  const uploads = getSessionUploads(syncSnapshot, sessionId);

  if (uploads.length === 0) {
    return null;
  }

  return `${uploads.length} saved file${uploads.length === 1 ? "" : "s"}`;
}

function getRecentUploads(syncSnapshot) {
  return (syncSnapshot?.uploads ?? [])
    .slice()
    .sort((left, right) => (right.updatedAt || right.createdAt || "").localeCompare(left.updatedAt || left.createdAt || ""))
    .slice(0, 3);
}

function getSessionUploads(syncSnapshot, sessionId) {
  return (syncSnapshot?.uploads ?? [])
    .filter((upload) => upload.sessionId === sessionId)
    .slice()
    .sort((left, right) => (right.updatedAt || right.createdAt || "").localeCompare(left.updatedAt || left.createdAt || ""));
}

function buildFeedUploadSupport(syncSnapshot, upload) {
  const deviceLabel = findDeviceLabel(syncSnapshot, upload.deviceId);
  const sessionLabel = findSessionLabel(syncSnapshot, upload.sessionId);

  return [
    upload.uploadKind === "artifact" ? "Session artifact" : "Device upload",
    humanizeUploadStatus(upload.status),
    sessionLabel || deviceLabel || (upload.sessionId ? `Session ${upload.sessionId}` : "Saved file")
  ]
    .filter(Boolean)
    .join(" • ");
}

function findDeviceLabel(syncSnapshot, deviceId) {
  if (!deviceId) {
    return null;
  }

  const device = (syncSnapshot?.devices ?? []).find((entry) => entry.deviceId === deviceId);
  return device?.label || null;
}

function findSessionLabel(syncSnapshot, sessionId) {
  if (!sessionId) {
    return null;
  }

  const session = (syncSnapshot?.sessions ?? []).find((entry) => entry.sessionId === sessionId);
  return session?.title || null;
}

function normalizePathname(pathname) {
  const normalized = String(pathname || "/").trim();

  if (!normalized || normalized === "/index.html") {
    return "/";
  }

  const withLeadingSlash = normalized.startsWith("/") ? normalized : `/${normalized}`;
  return withLeadingSlash.endsWith("/") ? withLeadingSlash : `${withLeadingSlash}/`;
}

function readString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

const liveNavigationRoutes = [
  {
    id: "home",
    path: "/",
    navLabel: "Home",
    title: "DeskPilot",
    routeHint: "See the account overview and browser sign-in state first."
  },
  {
    id: "devices",
    path: "/devices/",
    navLabel: "Devices",
    title: "Devices",
    routeHint: "Watch linked devices update in real time without refreshing the browser."
  },
  {
    id: "prompt",
    path: "/prompt/",
    navLabel: "Prompt",
    title: "Prompt",
    routeHint: "Send live prompts into the owner queue and keep the latest status visible here."
  },
  {
    id: "files",
    path: "/files/",
    navLabel: "Files",
    title: "Files",
    routeHint: "Open saved screenshots, artifacts, and uploads without losing the thread."
  },
  {
    id: "feed",
    path: "/feed/",
    navLabel: "Activity",
    title: "Activity",
    showInNav: false,
    routeHint: "Read short, plain-English queue and session updates without digging through raw logs."
  },
  {
    id: "history",
    path: "/history/",
    navLabel: "History",
    title: "History",
    routeHint: "Live session history will follow once device and prompt subscriptions are in place."
  },
  {
    id: "session",
    path: "/session/",
    navLabel: "Session",
    title: "Session",
    showInNav: false,
    routeHint: "The separate session screen stays distinct from prompting and control."
  },
  {
    id: "settings",
    path: "/settings/",
    navLabel: "Settings",
    title: "Settings",
    routeHint: "Adjust account and product preferences without digging through runtime detail."
  },
  {
    id: "remote-control",
    path: "/remote-control/",
    navLabel: "Control",
    title: "Remote control",
    routeHint: "Remote control stays on its own clean screen."
  }
];

const routeByPath = new Map(liveNavigationRoutes.map((route) => [
  normalizePathname(route.path),
  {
    ...route,
    intro: route.id === "home"
      ? "Your live DeskPilot browser workspace is open."
      : `${route.title} is opening inside the live browser runtime.`,
    message: route.routeHint,
    nextStep: route.id === "home"
      ? "Open another section when you want to continue."
      : "Stay here while the next live browser slice lands.",
    primaryActionLabel: route.id === "home" ? "Stay on home" : `Open ${route.title}`
  }
]));

const authRouteByPath = new Map([
  ["/login/", {
    id: "login",
    navLabel: "Log in",
    title: "Log in",
    intro: "Open your DeskPilot account.",
    message: "Email-first sign-in keeps DeskPilot easy to understand.",
    nextStep: "Enter your details and continue."
  }],
  ["/signup/", {
    id: "signup",
    navLabel: "Create account",
    title: "Create account",
    intro: "Create a DeskPilot account.",
    message: "A single account keeps your devices, sessions, files, and replies together.",
    nextStep: "Fill in the details below to get started."
  }],
  ["/forgot-password/", {
    id: "forgot-password",
    navLabel: "Reset password",
    title: "Reset password",
    intro: "Recover your DeskPilot account.",
    message: "DeskPilot can send a reset link so you can get back in quickly.",
    nextStep: "Enter your email and check your inbox."
  }]
]);

routeByPath.set("/devices/front-desk-mac/", routeByPath.get("/devices/"));
routeByPath.set("/login/", authRouteByPath.get("/login/"));
routeByPath.set("/signup/", authRouteByPath.get("/signup/"));
routeByPath.set("/forgot-password/", authRouteByPath.get("/forgot-password/"));

function resolveAuthRouteMode(pathname = "/") {
  const normalized = normalizePathname(pathname);

  if (normalized === "/login/") {
    return "login";
  }

  if (normalized === "/forgot-password/") {
    return "forgot";
  }

  return "signup";
}

function resolvePrimaryAuthAction(authMode) {
  if (authMode === "login") {
    return "sign-in-email";
  }

  if (authMode === "forgot") {
    return "reset-password";
  }

  return "sign-up-email";
}

function resolveBusyAuthAction(authMode) {
  if (authMode === "login") {
    return "sign_in_email";
  }

  if (authMode === "forgot") {
    return "reset_password";
  }

  return "sign_up_email";
}

function resolvePrimaryAuthLabel(authMode, busyAction, useEmulator) {
  const busyActionName = resolveBusyAuthAction(authMode);

  if (busyAction === busyActionName) {
    if (authMode === "login") {
      return "Logging in";
    }

    if (authMode === "forgot") {
      return "Sending link";
    }

    return "Creating account";
  }

  if (authMode === "login") {
    return "Log in";
  }

  if (authMode === "forgot") {
    return useEmulator ? "Trigger reset in emulator" : "Send reset link";
  }

  return "Create account";
}

function resolveAuthSupportCopy(authMode, useEmulator) {
  if (authMode === "forgot") {
    return useEmulator
      ? "The local auth emulator will accept the reset request without sending a real email."
      : "DeskPilot will send a reset email if this address matches an existing account.";
  }

  if (authMode === "login") {
    return useEmulator
      ? "You can use email and password here, or use the quick local sign-in button for emulator testing."
      : "Use the same account you will keep signed in on your host computer.";
  }

  return "DeskPilot will keep your account, devices, sessions, and files tied together from the start.";
}
