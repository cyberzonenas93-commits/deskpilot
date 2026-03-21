import {
  renderList,
  renderListRow,
  renderMetricGrid,
  renderNoticeBanner,
  renderPageShell,
  renderPromptCard
} from "../../../packages/ui/src/index.js";

export function renderWindowsDesktopProductShell({
  view = "welcome",
  account = null,
  device = null,
  deviceLabel = "",
  authForm = {},
  permissions = createWindowsPermissionChecklist(),
  hostStatus = {},
  notice = null
} = {}) {
  const titleByView = {
    welcome: "DeskPilot for Windows",
    auth: "Sign in to connect this PC",
    onboarding: "Name this PC and finish setup",
    permissions: "Finish a few Windows permissions",
    ready: "DeskPilot is ready on this PC"
  };
  const introByView = {
    welcome: "A calm host app for prompts, remote help, and connected-device status.",
    auth: "Use the same DeskPilot account you use in the browser so this PC appears in your device list.",
    onboarding: "Give this PC a clear name, then walk through the last setup steps.",
    permissions: "DeskPilot keeps the permission setup short and visible so you know exactly what still needs attention.",
    ready: "This PC can stay linked in the background and be ready when you need it."
  };

  const sections = [];

  if (notice) {
    sections.push(renderNoticeBanner({
      kind: notice.kind || "success",
      eyebrow: notice.eyebrow || "DeskPilot for Windows",
      title: notice.title,
      message: notice.message,
      nextStep: notice.nextStep || null
    }));
  }

  sections.push(renderStageNavigation({
    currentView: view
  }));

  if (view === "welcome") {
    sections.push(renderWelcomeSection());
  }

  if (view === "auth") {
    sections.push(renderAuthSection({
      authForm
    }));
  }

  if (view === "onboarding") {
    sections.push(renderOnboardingSection({
      account,
      deviceLabel,
      hostStatus
    }));
  }

  if (view === "permissions") {
    sections.push(renderPermissionSection({
      permissions
    }));
  }

  if (view === "ready") {
    sections.push(renderReadySection({
      account,
      device,
      deviceLabel,
      hostStatus,
      permissions
    }));
  }

  return renderPageShell({
    eyebrow: "DeskPilot for Windows",
    title: titleByView[view] || "DeskPilot for Windows",
    intro: introByView[view] || "DeskPilot host shell",
    sections
  });
}

export function createWindowsPermissionChecklist({
  screen = false,
  input = false,
  fileBrowser = false
} = {}) {
  return {
    screen,
    input,
    fileBrowser
  };
}

function renderStageNavigation({ currentView }) {
  return `
    <section class="dp-card">
      ${renderMetricGrid({
        items: [
          {
            label: "Welcome",
            value: currentView === "welcome" ? "Now" : "Step 1",
            supportingText: "Understand what DeskPilot does."
          },
          {
            label: "Account",
            value: currentView === "auth" ? "Now" : "Step 2",
            supportingText: "Sign in with your DeskPilot account."
          },
          {
            label: "Setup",
            value: currentView === "onboarding" || currentView === "permissions" ? "Now" : "Step 3",
            supportingText: "Name this PC and allow access."
          },
          {
            label: "Ready",
            value: currentView === "ready" ? "Live" : "Step 4",
            supportingText: "Keep this PC linked in the background."
          }
        ]
      })}
    </section>
  `.trim();
}

function renderWelcomeSection() {
  return [
    renderPromptCard({
      eyebrow: "What this app does",
      title: "Keep this PC ready without hovering over it",
      prompt: "DeskPilot keeps this PC linked to your account so you can prompt it, open remote control when needed, and stay in sync with your browser workspace.",
      primaryAction: "Continue",
      secondaryAction: "Learn the flow"
    }),
    `
      <section class="dp-card">
        <div class="dp-section-head">
          <p class="dp-eyebrow">How first run works</p>
          <h2 class="dp-section-head__title">A short setup path</h2>
          <p class="dp-section-head__copy">You sign in, name this PC, allow the right permissions, and then DeskPilot can stay quietly ready in the background.</p>
        </div>
        ${renderList({
          rows: [
            renderListRow({
              label: "Sign in on this PC",
              supportingText: "Use the same account you already use in the browser.",
              badge: "next"
            }),
            renderListRow({
              label: "Give this PC a clear name",
              supportingText: "Choose a name you will instantly recognise from your device list.",
              badge: "later"
            }),
            renderListRow({
              label: "Allow screen and control access",
              supportingText: "DeskPilot keeps these steps visible instead of hiding them behind technical setup.",
              badge: "later"
            })
          ]
        })}
        <div class="dp-actions">
          <button class="dp-button" type="button" data-action="desktop-open-auth">Continue</button>
        </div>
      </section>
    `.trim()
  ].join("");
}

function renderAuthSection({ authForm }) {
  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Account</p>
        <h2 class="dp-section-head__title">Create or open your account</h2>
        <p class="dp-section-head__copy">This PC will show up in the same DeskPilot account you use on the web.</p>
      </div>
      <label class="dp-field">
        <span class="dp-field__label">Your name</span>
        <input class="dp-input" data-input="auth-display-name" type="text" value="${escapeAttribute(authForm.displayName || "")}" />
      </label>
      <label class="dp-field">
        <span class="dp-field__label">Email</span>
        <input class="dp-input" data-input="auth-email" type="email" value="${escapeAttribute(authForm.email || "")}" />
      </label>
      <label class="dp-field">
        <span class="dp-field__label">Password</span>
        <input class="dp-input" data-input="auth-password" type="password" value="${escapeAttribute(authForm.password || "")}" />
      </label>
      <label class="dp-field">
        <span class="dp-field__label">Confirm password</span>
        <input class="dp-input" data-input="auth-confirm-password" type="password" value="${escapeAttribute(authForm.confirmPassword || "")}" />
      </label>
      <div class="dp-actions">
        <button class="dp-button" type="button" data-action="desktop-sign-up">${escapeHtml(authForm.busyAction === "sign_up" ? "Creating account" : "Create account")}</button>
        <button class="dp-button dp-button--secondary" type="button" data-action="desktop-log-in">${escapeHtml(authForm.busyAction === "log_in" ? "Logging in" : "Log in")}</button>
        <button class="dp-button dp-button--secondary" type="button" data-action="desktop-reset-password">Reset password</button>
      </div>
    </section>
  `.trim();
}

function renderOnboardingSection({
  account,
  deviceLabel,
  hostStatus
}) {
  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Onboarding</p>
        <h2 class="dp-section-head__title">Name this PC and keep going</h2>
        <p class="dp-section-head__copy">A clear device name makes the rest of DeskPilot easier to understand from your phone or browser later.</p>
      </div>
      <label class="dp-field">
        <span class="dp-field__label">Device name</span>
        <input class="dp-input" data-input="device-label" type="text" value="${escapeAttribute(deviceLabel || "")}" />
      </label>
      ${renderMetricGrid({
        items: [
          {
            label: "Account",
            value: account?.label || account?.displayName || "DeskPilot account",
            supportingText: account?.email || "Signed-in account"
          },
          {
            label: "Host state",
            value: resolveFriendlyHostStateLabel(hostStatus.stateLabel || "Waiting"),
            supportingText: hostStatus.message || "DeskPilot will register this PC after setup continues."
          }
        ]
      })}
      <div class="dp-actions">
        <button class="dp-button" type="button" data-action="desktop-save-device-name">Continue</button>
      </div>
    </section>
  `.trim();
}

function renderPermissionSection({ permissions }) {
  return `
    <section class="dp-card">
      <div class="dp-section-head">
        <p class="dp-eyebrow">Permissions</p>
        <h2 class="dp-section-head__title">Keep full access visible</h2>
        <p class="dp-section-head__copy">DeskPilot keeps full permissions on by default for the owner, and it shows each step clearly instead of hiding it behind system jargon.</p>
      </div>
      ${renderList({
        rows: [
          renderListRow({
            label: "Screen capture",
            supportingText: permissions.screen
              ? "DeskPilot can share this PC screen when a session starts."
              : "Allow screen capture, then confirm it here.",
            badge: permissions.screen ? "done" : "next"
          }),
          renderListRow({
            label: "Input control",
            supportingText: permissions.input
              ? "DeskPilot can use keyboard, pointer, and scroll control when you allow it."
              : "Allow input control so remote help can move beyond view only.",
            badge: permissions.input ? "done" : "next"
          }),
          renderListRow({
            label: "File access",
            supportingText: permissions.fileBrowser
              ? "DeskPilot can keep file paths safely inside your allowed space."
              : "Optional, but useful if you want the host to handle files later.",
            badge: permissions.fileBrowser ? "done" : "later"
          })
        ]
      })}
      <div class="dp-actions">
        <button class="dp-button" type="button" data-action="desktop-mark-screen-ready">Screen is allowed</button>
        <button class="dp-button dp-button--secondary" type="button" data-action="desktop-mark-input-ready">Input is allowed</button>
        <button class="dp-button dp-button--secondary" type="button" data-action="desktop-mark-files-ready">Files are allowed</button>
        <button class="dp-button dp-button--secondary" type="button" data-action="desktop-open-ready">Continue</button>
      </div>
    </section>
  `.trim();
}

function renderReadySection({
  account,
  device,
  deviceLabel,
  hostStatus,
  permissions
}) {
  const hostStateLabel = resolveFriendlyHostStateLabel(
    hostStatus.stateLabel || device?.status || (permissions.screen && permissions.input ? "ready" : "needs_attention")
  );

  return [
    renderNoticeBanner({
      kind: hostStatus.kind || "success",
      eyebrow: "Ready",
      title: "DeskPilot is ready on this PC",
      message: hostStatus.message || "This PC is linked to your account and can stay available in the background.",
      nextStep: "Leave DeskPilot running. Return here any time you want to check the host state."
    }),
    `
      <section class="dp-card">
        <div class="dp-section-head">
          <p class="dp-eyebrow">Status</p>
          <h2 class="dp-section-head__title">${escapeHtml(device?.label || deviceLabel || "This PC")}</h2>
          <p class="dp-section-head__copy">This screen stays short on purpose. You should be able to trust it at a glance.</p>
        </div>
        ${renderMetricGrid({
          items: [
            {
              label: "Workspace",
              value: account?.label || "DeskPilot account",
              supportingText: account?.email || "Signed-in account"
            },
            {
              label: "Host",
              value: hostStateLabel,
              supportingText: hostStatus.detail || "DeskPilot will keep this PC visible to your account."
            },
            {
              label: "Permissions",
              value: permissions.screen && permissions.input ? "Ready" : "Needs attention",
              supportingText: permissions.screen && permissions.input
                ? "Screen and control access are in place."
                : "Finish screen and control access if you want full remote help."
            },
            {
              label: "Background",
              value: "Enabled",
              supportingText: "Closing the window keeps DeskPilot running quietly. Use the tray icon to reopen it."
            }
          ]
        })}
        <div class="dp-actions">
          <button class="dp-button" type="button" data-action="desktop-open-permissions">Review permissions</button>
          <button class="dp-button dp-button--secondary" type="button" data-action="desktop-open-auth">Switch account</button>
        </div>
      </section>
    `.trim()
  ].join("");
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

function resolveFriendlyHostStateLabel(value) {
  const normalized = String(value || "").trim().toLowerCase();

  if (!normalized) {
    return "Waiting";
  }

  if (normalized === "registered" || normalized === "refreshed" || normalized === "heartbeat" || normalized === "ready" || normalized === "online") {
    return "Ready";
  }

  if (normalized.includes("reconnect")) {
    return "Reconnecting";
  }

  if (normalized.includes("warning") || normalized.includes("attention") || normalized.includes("offline")) {
    return "Needs attention";
  }

  return normalized.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}
