import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build as buildWithEsbuild } from "esbuild";

import { createSyncEngine } from "../../../packages/sync-engine/src/index.js";
import { createSignalingService } from "../../../services/signaling/src/index.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryJsPath = path.join(packageRoot, "src/index.js");
const entryTypesPath = path.join(packageRoot, "src/index.d.ts");
const desktopHtmlPath = path.join(packageRoot, "src/app.html");
const desktopRendererPath = path.join(packageRoot, "src/app-renderer.js");
const desktopMainPath = path.join(packageRoot, "src/electron-main.js");
const productShellPath = path.join(packageRoot, "src/product-shell.js");
const distDirectoryPath = path.join(packageRoot, "dist");
const bundledRendererPath = path.join(distDirectoryPath, "app-renderer.js");
const bundledHtmlPath = path.join(distDirectoryPath, "app.html");

assert.ok(fs.existsSync(entryJsPath), "Missing src/index.js");
assert.ok(fs.existsSync(entryTypesPath), "Missing src/index.d.ts");
assert.ok(fs.existsSync(desktopHtmlPath), "Missing src/app.html");
assert.ok(fs.existsSync(desktopRendererPath), "Missing src/app-renderer.js");
assert.ok(fs.existsSync(desktopMainPath), "Missing src/electron-main.js");
assert.ok(fs.existsSync(productShellPath), "Missing src/product-shell.js");

fs.mkdirSync(distDirectoryPath, {
  recursive: true
});

await buildWithEsbuild({
  entryPoints: [desktopRendererPath],
  bundle: true,
  format: "esm",
  outfile: bundledRendererPath,
  platform: "browser",
  target: ["chrome120"],
  logLevel: "silent"
});

fs.writeFileSync(bundledHtmlPath, `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>DeskPilot for Mac</title>
  </head>
  <body>
    <div data-deskpilot-desktop-root></div>
    <script type="module" src="./app-renderer.js"></script>
  </body>
</html>
`);

assert.ok(fs.existsSync(bundledRendererPath), "Missing dist/app-renderer.js");
assert.ok(fs.existsSync(bundledHtmlPath), "Missing dist/app.html");

const desktopMac = await import(pathToFileURL(entryJsPath).href);
const macProductShell = await import(pathToFileURL(productShellPath).href);

const firstLaunch = desktopMac.renderMacHostShell();
const welcomeShell = macProductShell.renderMacDesktopProductShell({
  view: "welcome"
});
const signedIn = desktopMac.renderMacHostShell({
  state: "signed_in",
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  device: {
    deviceId: "mac-host-1",
    label: "Front Desk Mac",
    status: "ready for setup"
  }
});
const bootEnvelope = desktopMac.createMacHostBootEnvelope({
  accountId: "acct-1",
  deviceId: "mac-host-1"
});
const registration = await desktopMac.registerMacHost({
  syncEngine: createSyncEngine({ accountId: "acct-1" }),
  accountId: "acct-1",
  deviceId: "mac-host-1",
  deviceLabel: "Front Desk Mac",
  now: () => "2026-03-17T05:10:00.000Z"
});
const registrationView = desktopMac.renderMacHostRegistration({
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  registration
});
const presenceRuntime = desktopMac.createMacHostPresenceRuntime({
  syncEngine: createSyncEngine({ accountId: "acct-1" }),
  accountId: "acct-1",
  deviceId: "mac-host-1",
  deviceLabel: "Front Desk Mac",
  now: (() => {
    const timestamps = [
      "2026-03-17T05:20:00.000Z",
      "2026-03-17T05:21:00.000Z"
    ];

    return () => timestamps.shift() || "2026-03-17T05:22:00.000Z";
  })(),
  persistDevice: async () => {}
});
await presenceRuntime.start();
const heartbeat = await presenceRuntime.heartbeat({
  currentQueueItemId: "queue-1",
  currentSessionId: "session-1"
});
const permissionsView = desktopMac.renderMacPermissionsCheck({
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  device: {
    deviceId: "mac-host-1",
    label: "Front Desk Mac"
  },
  checks: {
    screen: true,
    input: true,
    file_browser: false
  }
});
const persistedSessions = new Map();
const signalingService = createSignalingService({
  loadPersistedSession: async ({ accountId, sessionId }) => persistedSessions.get(`${accountId}:${sessionId}`) || null,
  persistSession: async ({ accountId, sessionId, session }) => {
    persistedSessions.set(`${accountId}:${sessionId}`, structuredClone(session));
  }
});
const startedStream = await desktopMac.startMacScreenStream({
  signalingService,
  presenceRuntime,
  authenticatedAccountId: "acct-1",
  accountId: "acct-1",
  deviceId: "mac-host-1",
  sessionId: "stream-1"
});
const streamingView = desktopMac.renderMacStreamingShell({
  device: {
    deviceId: "mac-host-1",
    label: "Front Desk Mac"
  },
  streamState: startedStream
});
const inputState = desktopMac.applyMacInputEvent({
  checks: {
    screen: true,
    input: true
  },
  streamState: startedStream,
  event: {
    action: "pointer_move",
    x: 120,
    y: 80
  }
});
const inputView = desktopMac.renderMacInputControlShell({
  device: {
    deviceId: "mac-host-1",
    label: "Front Desk Mac"
  },
  streamState: startedStream,
  inputState
});
const browsePath = desktopMac.evaluateMacBrowsePath({
  rootPaths: ["/Users/agent/Documents", "/Users/agent/Desktop"],
  targetPath: "/Users/agent/Documents/project-notes",
  checks: {
    file_browser: true
  }
});
const uploadTarget = desktopMac.createMacUploadTarget({
  authenticatedAccountId: "acct-1",
  accountId: "acct-1",
  deviceId: "mac-host-1",
  relativePath: "captures/screen.png"
});
const runtimeShell = desktopMac.createMacDesktopShellApp({
  stage: "ready",
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  device: {
    deviceId: "mac-host-1",
    label: "Front Desk Mac",
    status: "online"
  },
  presence: {
    status: "online",
    device: {
      deviceId: "mac-host-1",
      label: "Front Desk Mac",
      status: "online"
    }
  },
  streamState: {
    state: "active"
  },
  background: {
    enabled: true,
    startHidden: true
  }
});
const runtimeReadyView = desktopMac.renderMacDesktopReadyState({
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  presence: {
    status: "online",
    device: {
      deviceId: "mac-host-1",
      label: "Front Desk Mac",
      status: "online"
    }
  },
  streamState: {
    state: "active"
  },
  checks: {
    screen: true,
    input: true,
    file_browser: true,
    clipboard: true,
    microphone: true
  }
});
const runtimeBackgroundView = desktopMac.renderMacDesktopBackgroundMode({
  background: {
    enabled: true,
    startHidden: true
  }
});

assert.match(firstLaunch, /This Mac is ready to become a DeskPilot host/);
assert.match(firstLaunch, /Not signed in yet/);
assert.match(welcomeShell, /DeskPilot for Mac/);
assert.match(welcomeShell, /data-action="desktop-open-auth"/);
assert.match(signedIn, /Front Desk Mac/);
assert.match(signedIn, /Support desk/);
assert.equal(bootEnvelope.payload.commandType, "register_device");
assert.equal(bootEnvelope.payload.args.platform, "mac");
assert.equal(registration.status, "registered");
assert.equal(heartbeat.status, "heartbeat");
assert.match(registrationView, /Host registration is complete/);
assert.match(permissionsView, /Full control is on, with a few limits/);
assert.match(permissionsView, /Full access is on by default for the owner/);
assert.match(streamingView, /Screen stream is ready/);
assert.equal(startedStream.presence.device.currentSessionId, "stream-1");
assert.match(streamingView, /Input control/);
assert.match(inputView, /Input control is ready/);
assert.match(inputView, /Pointer moved to 120, 80/);
assert.equal(browsePath.allowed, true);
assert.equal(uploadTarget.allowed, true);
assert.equal(runtimeShell.appId, "deskpilot.desktop.mac");
assert.equal(runtimeShell.tray.supported, true);
assert.match(runtimeShell.html, /deskpilot-mac-product-shell/);
assert.match(runtimeReadyView, /DeskPilot is ready on this Mac/);
assert.match(runtimeReadyView, /Host status: online and ready/);
assert.match(runtimeBackgroundView, /menu bar/i);

console.log("desktop-mac build check passed.");
