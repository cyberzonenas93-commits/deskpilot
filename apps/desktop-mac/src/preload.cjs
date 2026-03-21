"use strict";

// Preload script: runs in a Node.js context before the renderer page loads.
// Exposes a minimal, safe bridge (window.electronBridge) to the renderer via
// contextBridge, replacing the previous nodeIntegration: true approach.
//
// GOOGLE_APPLICATION_CREDENTIALS note: the main process uses firebase-admin for
// background presence heartbeats. Set GOOGLE_APPLICATION_CREDENTIALS to a GCP
// service account JSON key path, or run `gcloud auth application-default login`
// on developer machines. See .env.example for details.

const { contextBridge, ipcRenderer } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const ALLOWED_ENV_PREFIXES = ["DESKPILOT_"];
const ALLOWED_ENV_KEYS = ["GCLOUD_PROJECT", "FIREBASE_CONFIG", "FIRESTORE_EMULATOR_HOST"];

const filteredEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) => ALLOWED_ENV_PREFIXES.some((prefix) => k.startsWith(prefix)) || ALLOWED_ENV_KEYS.includes(k)
  )
);

contextBridge.exposeInMainWorld("electronBridge", {
  ipcRenderer: {
    send(channel, ...args) {
      ipcRenderer.send(channel, ...args);
    },
    on(channel, callback) {
      // Pass null as the first arg so existing (_event, data) callbacks keep working.
      ipcRenderer.on(channel, (_evt, ...args) => callback(null, ...args));
    }
  },
  env: filteredEnv,
  fs: {
    existsSync: (p) => fs.existsSync(p),
    readFileSync: (p, encoding) => fs.readFileSync(p, encoding),
    mkdirSync: (p, opts) => fs.mkdirSync(p, opts),
    writeFileSync: (p, data, encoding) => fs.writeFileSync(p, data, encoding)
  },
  path: {
    dirname: (p) => path.dirname(p),
    join: (...args) => path.join(...args)
  },
  os: {
    homedir: () => os.homedir()
  }
});
