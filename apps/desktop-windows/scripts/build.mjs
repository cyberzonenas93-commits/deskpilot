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
    <title>DeskPilot for Windows</title>
  </head>
  <body>
    <div data-deskpilot-desktop-root></div>
    <script type="module" src="./app-renderer.js"></script>
  </body>
</html>
`);

assert.ok(fs.existsSync(bundledRendererPath), "Missing dist/app-renderer.js");
assert.ok(fs.existsSync(bundledHtmlPath), "Missing dist/app.html");

const desktopWindows = await import(pathToFileURL(entryJsPath).href);
const windowsProductShell = await import(pathToFileURL(productShellPath).href);

const firstLaunch = desktopWindows.renderWindowsHostShell();
const welcomeShell = windowsProductShell.renderWindowsDesktopProductShell({
  view: "welcome"
});
const signedIn = desktopWindows.renderWindowsHostShell({
  state: "signed_in",
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  device: {
    deviceId: "windows-host-1",
    label: "Back Office PC",
    status: "ready for setup"
  }
});
const bootEnvelope = desktopWindows.createWindowsHostBootEnvelope({
  accountId: "acct-1",
  deviceId: "windows-host-1"
});
const registration = await desktopWindows.registerWindowsHost({
  syncEngine: createSyncEngine({ accountId: "acct-1" }),
  accountId: "acct-1",
  deviceId: "windows-host-1",
  deviceLabel: "Back Office PC",
  now: () => "2026-03-17T06:10:00.000Z"
});
const registrationView = desktopWindows.renderWindowsHostRegistration({
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  registration
});
const presenceRuntime = desktopWindows.createWindowsHostPresenceRuntime({
  syncEngine: createSyncEngine({ accountId: "acct-1" }),
  accountId: "acct-1",
  deviceId: "windows-host-1",
  deviceLabel: "Back Office PC",
  now: (() => {
    const timestamps = [
      "2026-03-17T06:20:00.000Z",
      "2026-03-17T06:21:00.000Z"
    ];

    return () => timestamps.shift() || "2026-03-17T06:22:00.000Z";
  })(),
  persistDevice: async () => {}
});
await presenceRuntime.start();
const heartbeat = await presenceRuntime.heartbeat({
  currentQueueItemId: "queue-1",
  currentSessionId: "session-1"
});
const persistedSessions = new Map();
const persistedSignalingService = createSignalingService({
  loadPersistedSession: async ({ accountId, sessionId }) => persistedSessions.get(`${accountId}:${sessionId}`) || null,
  persistSession: async ({ accountId, sessionId, session }) => {
    persistedSessions.set(`${accountId}:${sessionId}`, structuredClone(session));
  }
});
const startedStream = await desktopWindows.startWindowsScreenStream({
  signalingService: persistedSignalingService,
  presenceRuntime,
  authenticatedAccountId: "acct-1",
  accountId: "acct-1",
  deviceId: "windows-host-1",
  sessionId: "stream-1"
});
const streamingView = desktopWindows.renderWindowsStreamingShell({
  device: {
    deviceId: "windows-host-1",
    label: "Back Office PC"
  },
  streamState: startedStream
});
const browsePath = desktopWindows.evaluateWindowsBrowsePath({
  rootPaths: ["C:/Users/agent/Documents", "C:/Users/agent/Desktop"],
  targetPath: "C:/Users/agent/Documents/project-notes",
  checks: {
    file_browser: true
  }
});
const uploadTarget = desktopWindows.createWindowsUploadTarget({
  authenticatedAccountId: "acct-1",
  accountId: "acct-1",
  deviceId: "windows-host-1",
  relativePath: "captures/screen.png"
});
const runtimeShell = desktopWindows.createWindowsDesktopShellApp({
  stage: "ready",
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  device: {
    deviceId: "windows-host-1",
    label: "Back Office PC",
    status: "online"
  },
  presence: {
    status: "online",
    device: {
      deviceId: "windows-host-1",
      label: "Back Office PC",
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
const runtimeReadyView = desktopWindows.renderWindowsDesktopReadyState({
  account: {
    accountId: "acct-1",
    label: "Support desk"
  },
  presence: {
    status: "online",
    device: {
      deviceId: "windows-host-1",
      label: "Back Office PC",
      status: "online"
    }
  },
  streamState: {
    state: "active"
  },
  checks: {
    screen: true,
    input: true
  },
  platform: "win32"
});
const runtimeBackgroundView = desktopWindows.renderWindowsDesktopBackgroundMode({
  background: {
    enabled: true,
    startHidden: true
  }
});

assert.match(firstLaunch, /This Windows PC is ready to become a DeskPilot host/);
assert.match(firstLaunch, /Not signed in yet/);
assert.match(welcomeShell, /DeskPilot for Windows/);
assert.match(welcomeShell, /data-action="desktop-open-auth"/);
assert.match(signedIn, /Back Office PC/);
assert.match(signedIn, /Support desk/);
assert.equal(bootEnvelope.payload.commandType, "register_device");
assert.equal(bootEnvelope.payload.args.platform, "windows");
assert.equal(registration.status, "registered");
assert.match(registrationView, /Windows host registration is complete/);
assert.equal(heartbeat.status, "heartbeat");
assert.match(streamingView, /Screen stream is ready/);
assert.match(streamingView, /Host status/);
assert.equal(startedStream.presence.device.currentSessionId, "stream-1");
assert.match(streamingView, /Input control/);
assert.equal(browsePath.allowed, true);
assert.equal(uploadTarget.allowed, true);
assert.equal(runtimeShell.appId, "deskpilot.desktop.windows");
assert.equal(runtimeShell.tray.supported, true);
assert.match(runtimeShell.html, /deskpilot-windows-product-shell/);
assert.match(runtimeReadyView, /DeskPilot is nearly ready|DeskPilot is ready on this PC/);
assert.match(runtimeReadyView, /Host status: online and ready/);
assert.match(runtimeBackgroundView, /system tray/i);

console.log("desktop-windows build check passed.");
