import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

export function readFirebaseAdminRuntimeEnv({
  env = process.env,
  overrides = {}
} = {}) {
  const firebaseConfig = parseFirebaseConfig(env.FIREBASE_CONFIG);
  const firestoreEmulatorHost = readValue(
    overrides.firestoreEmulatorHost,
    env.DESKPILOT_FIRESTORE_EMULATOR_HOST,
    env.FIRESTORE_EMULATOR_HOST
  );

  return {
    projectId: readValue(
      overrides.projectId,
      env.DESKPILOT_FIREBASE_PROJECT_ID,
      env.GCLOUD_PROJECT,
      firebaseConfig.projectId
    ),
    useEmulator: readBoolean(overrides.useEmulator)
      ?? readBoolean(env.DESKPILOT_USE_FIREBASE_EMULATOR)
      ?? Boolean(firestoreEmulatorHost),
    firestoreEmulatorHost
  };
}

export function createFirebaseAdminApp({
  config = readFirebaseAdminRuntimeEnv(),
  appName = "[DEFAULT]"
} = {}) {
  if (!config.projectId) {
    throw new Error("DeskPilot needs DESKPILOT_FIREBASE_PROJECT_ID or GCLOUD_PROJECT before it can create a Firebase admin app.");
  }

  const existing = getApps().find((app) => app.name === appName);

  if (existing) {
    return existing;
  }

  return initializeApp({
    projectId: config.projectId
  }, appName);
}

export function createAdminFirestore({
  app = null,
  config = readFirebaseAdminRuntimeEnv()
} = {}) {
  return getFirestore(app || createFirebaseAdminApp({ config }));
}

function parseFirebaseConfig(input) {
  if (!input) {
    return {};
  }

  try {
    const parsed = JSON.parse(input);
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    return {};
  }
}

function readValue(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return null;
}

function readBoolean(value) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toLowerCase();

  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  return null;
}
