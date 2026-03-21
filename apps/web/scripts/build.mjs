import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build as bundle } from "esbuild";

import { resolveTransportIceServers } from "../../../packages/protocol/src/index.js";
import { readFirebaseRuntimeEnv } from "../../../packages/sync-engine/src/index.js";
import { exportStaticSite } from "./export-static.mjs";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryJsPath = path.join(packageRoot, "src/index.js");
const entryTypesPath = path.join(packageRoot, "src/index.d.ts");
const browserEntryPath = path.join(packageRoot, "src/browser-app.js");
const browserRuntimePath = path.join(packageRoot, "src/browser-runtime.js");
const distRoot = path.join(packageRoot, "dist");
const defaultProductionRuntimeConfig = {
  apiKey: "AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk",
  appId: "1:192578940522:web:a6f0514b48384848712413",
  authDomain: "deskpilot-1fad9.firebaseapp.com",
  messagingSenderId: "192578940522",
  projectId: "deskpilot-1fad9",
  storageBucket: "deskpilot-1fad9.firebasestorage.app",
  useEmulator: false
};
const defaultProductionSignalingOrigin = "https://deskpilot-signaling-192578940522.us-central1.run.app";

assert.ok(fs.existsSync(entryJsPath), "Missing src/index.js");
assert.ok(fs.existsSync(entryTypesPath), "Missing src/index.d.ts");
assert.ok(fs.existsSync(browserEntryPath), "Missing src/browser-app.js");
assert.ok(fs.existsSync(browserRuntimePath), "Missing src/browser-runtime.js");

const web = await import(pathToFileURL(entryJsPath).href);
const browserRuntime = await import(pathToFileURL(browserRuntimePath).href);

const signedOut = web.renderAuthShell({ state: "signed_out" });
const promptRequest = web.createWebPromptRequestEnvelope({
  accountId: "acct-1",
  deviceId: "device-1",
  prompt: "Help me reconnect the host."
});
const promptResult = web.renderPromptUi({
  state: "result",
  requestEnvelope: promptRequest,
  permissionChecks: {
    screen: true,
    input: true
  },
  responseEnvelope: web.createWebPromptResponseEnvelope({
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
  })
});

assert.match(signedOut, /Sign in to open your DeskPilot space/);
assert.match(promptResult, /Reply ready/);
assert.match(
  browserRuntime.renderBrowserRuntimeView({
    authState: "signed_out",
    currentPath: "/signup/",
    authFormState: {
      email: "avery@example.com",
      displayName: "Avery",
      password: "",
      confirmPassword: "",
      successMessage: null
    },
    useEmulator: false
  }),
  /A calm way to guide your computer from anywhere/
);

await exportStaticSite();
await writeBrowserRuntimeConfig();
await bundleBrowserApp();

assert.ok(fs.existsSync(path.join(distRoot, "index.html")), "Missing dist/index.html");
assert.ok(fs.existsSync(path.join(distRoot, "devices", "index.html")), "Missing dist/devices/index.html");
assert.ok(fs.existsSync(path.join(distRoot, "runtime-config.js")), "Missing dist/runtime-config.js");
assert.ok(fs.existsSync(path.join(distRoot, "assets", "browser-app.js")), "Missing dist/assets/browser-app.js");
assert.match(fs.readFileSync(path.join(distRoot, "index.html"), "utf8"), /data-deskpilot-root/);
assert.match(fs.readFileSync(path.join(distRoot, "runtime-config.js"), "utf8"), /__DESKPILOT_RUNTIME__/);

console.log("web build check passed.");

async function bundleBrowserApp() {
  await bundle({
    bundle: true,
    entryPoints: [browserEntryPath],
    format: "esm",
    outfile: path.join(distRoot, "assets", "browser-app.js"),
    platform: "browser",
    sourcemap: false,
    target: ["es2022"]
  });
}

async function writeBrowserRuntimeConfig() {
  const runtimeConfig = resolveBrowserRuntimeBuildConfig({
    env: process.env
  });
  const publicConfig = {
    apiKey: runtimeConfig.apiKey,
    appId: runtimeConfig.appId,
    authDomain: runtimeConfig.authDomain,
    authEmulatorHost: runtimeConfig.authEmulatorHost,
    firestoreEmulatorHost: runtimeConfig.firestoreEmulatorHost,
    iceServers: resolveTransportIceServers({
      env: process.env
    }),
    messagingSenderId: runtimeConfig.messagingSenderId,
    projectId: runtimeConfig.projectId,
    signalingOrigin: resolveBuildSignalingOrigin({
      env: process.env,
      useEmulator: runtimeConfig.useEmulator === true
    }),
    storageEmulatorHost: runtimeConfig.storageEmulatorHost,
    storageBucket: runtimeConfig.storageBucket,
    useEmulator: runtimeConfig.useEmulator
  };

  fs.writeFileSync(
    path.join(distRoot, "runtime-config.js"),
    `window.__DESKPILOT_RUNTIME__ = ${JSON.stringify(publicConfig, null, 2)};\n`
  );
}

function resolveBuildSignalingOrigin({
  env,
  useEmulator
}) {
  if (env.DESKPILOT_SIGNALING_ORIGIN) {
    return env.DESKPILOT_SIGNALING_ORIGIN;
  }

  if (useEmulator) {
    return "http://127.0.0.1:8787";
  }

  return defaultProductionSignalingOrigin;
}

function resolveBrowserRuntimeBuildConfig({
  env
}) {
  const runtimeConfig = readFirebaseRuntimeEnv({
    env
  });

  if (runtimeConfig.projectId && runtimeConfig.apiKey && runtimeConfig.appId) {
    return runtimeConfig;
  }

  const wantsEmulator =
    runtimeConfig.useEmulator === true
    || Boolean(runtimeConfig.authEmulatorHost || runtimeConfig.firestoreEmulatorHost || runtimeConfig.storageEmulatorHost);

  if (wantsEmulator) {
    return {
      ...runtimeConfig,
      apiKey: runtimeConfig.apiKey || "demo-deskpilot-api-key",
      appId: runtimeConfig.appId || "1:000000000000:web:deskpilot",
      authDomain: runtimeConfig.authDomain || "deskpilot-1fad9.firebaseapp.com",
      authEmulatorHost: runtimeConfig.authEmulatorHost || "127.0.0.1:9099",
      firestoreEmulatorHost: runtimeConfig.firestoreEmulatorHost || "127.0.0.1:8080",
      messagingSenderId: runtimeConfig.messagingSenderId || "000000000000",
      projectId: runtimeConfig.projectId || "deskpilot-1fad9",
      storageBucket: runtimeConfig.storageBucket || "deskpilot-1fad9.appspot.com",
      storageEmulatorHost: runtimeConfig.storageEmulatorHost || "127.0.0.1:9199",
      useEmulator: true
    };
  }

  return {
    ...defaultProductionRuntimeConfig,
    ...runtimeConfig,
    apiKey: runtimeConfig.apiKey || defaultProductionRuntimeConfig.apiKey,
    appId: runtimeConfig.appId || defaultProductionRuntimeConfig.appId,
    authDomain: runtimeConfig.authDomain || defaultProductionRuntimeConfig.authDomain,
    messagingSenderId: runtimeConfig.messagingSenderId || defaultProductionRuntimeConfig.messagingSenderId,
    projectId: runtimeConfig.projectId || defaultProductionRuntimeConfig.projectId,
    storageBucket: runtimeConfig.storageBucket || defaultProductionRuntimeConfig.storageBucket,
    authEmulatorHost: null,
    firestoreEmulatorHost: null,
    storageEmulatorHost: null,
    useEmulator: false
  };
}
