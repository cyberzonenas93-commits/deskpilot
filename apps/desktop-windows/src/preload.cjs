"use strict";

// Preload script: runs in a Node.js context before the renderer page loads.
// Exposes a minimal, safe bridge (window.electronBridge) to the renderer via
// contextBridge, replacing the previous nodeIntegration: true approach.

const { contextBridge } = require("electron");

const ALLOWED_ENV_PREFIXES = ["DESKPILOT_"];
const ALLOWED_ENV_KEYS = ["GCLOUD_PROJECT", "FIREBASE_CONFIG", "FIRESTORE_EMULATOR_HOST"];

const filteredEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) => ALLOWED_ENV_PREFIXES.some((prefix) => k.startsWith(prefix)) || ALLOWED_ENV_KEYS.includes(k)
  )
);

contextBridge.exposeInMainWorld("electronBridge", {
  env: filteredEnv
});
