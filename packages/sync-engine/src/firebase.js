import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";

const configuredAuths = new WeakSet();
const configuredFirestores = new WeakSet();
const configuredStorages = new WeakSet();

export function readFirebaseRuntimeEnv({
  env = process.env,
  overrides = {}
} = {}) {
  const firebaseConfig = parseFirebaseConfig(env.FIREBASE_CONFIG);
  const firestoreEmulatorHost = readValue(
    overrides.firestoreEmulatorHost,
    env.DESKPILOT_FIRESTORE_EMULATOR_HOST,
    env.FIRESTORE_EMULATOR_HOST
  );
  const authEmulatorHost = readValue(
    overrides.authEmulatorHost,
    env.DESKPILOT_AUTH_EMULATOR_HOST
  );
  const storageEmulatorHost = readValue(
    overrides.storageEmulatorHost,
    env.DESKPILOT_STORAGE_EMULATOR_HOST
  );
  const useEmulator = readBoolean(overrides.useEmulator)
    ?? readBoolean(env.DESKPILOT_USE_FIREBASE_EMULATOR)
    ?? Boolean(firestoreEmulatorHost || authEmulatorHost || storageEmulatorHost);
  const projectId = readValue(
    overrides.projectId,
    env.DESKPILOT_FIREBASE_PROJECT_ID,
    env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    firebaseConfig.projectId
  );

  return {
    apiKey: readValue(
      overrides.apiKey,
      env.DESKPILOT_FIREBASE_API_KEY,
      env.NEXT_PUBLIC_FIREBASE_API_KEY,
      useEmulator ? "demo-deskpilot-api-key" : null
    ),
    authDomain: readValue(
      overrides.authDomain,
      env.DESKPILOT_FIREBASE_AUTH_DOMAIN,
      env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId ? `${projectId}.firebaseapp.com` : null
    ),
    appId: readValue(
      overrides.appId,
      env.DESKPILOT_FIREBASE_APP_ID,
      env.NEXT_PUBLIC_FIREBASE_APP_ID,
      useEmulator ? "1:000000000000:web:deskpilot" : null
    ),
    storageBucket: readValue(
      overrides.storageBucket,
      env.DESKPILOT_FIREBASE_STORAGE_BUCKET,
      env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      firebaseConfig.storageBucket,
      projectId ? `${projectId}.appspot.com` : null
    ),
    messagingSenderId: readValue(
      overrides.messagingSenderId,
      env.DESKPILOT_FIREBASE_MESSAGING_SENDER_ID,
      env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      useEmulator ? "000000000000" : null
    ),
    projectId,
    useEmulator,
    authEmulatorHost,
    authEmulatorPort: authEmulatorHost ? splitHostAndPort(authEmulatorHost).port : null,
    firestoreEmulatorHost,
    firestoreEmulatorPort: firestoreEmulatorHost ? splitHostAndPort(firestoreEmulatorHost).port : null,
    storageEmulatorHost,
    storageEmulatorPort: storageEmulatorHost ? splitHostAndPort(storageEmulatorHost).port : null
  };
}

export function createFirebaseClientApp({
  config = readFirebaseRuntimeEnv(),
  appName = "[DEFAULT]"
} = {}) {
  assertClientRuntimeConfig(config);

  const existing = getApps().find((app) => app.name === appName);

  if (existing) {
    return existing;
  }

  return initializeApp({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    appId: config.appId,
    messagingSenderId: config.messagingSenderId,
    projectId: config.projectId,
    storageBucket: config.storageBucket
  }, appName);
}

export function createClientFirestore({
  app = null,
  config = readFirebaseRuntimeEnv()
} = {}) {
  const resolvedApp = app || createFirebaseClientApp({ config });
  const firestore = getFirestore(resolvedApp);

  if (config.useEmulator && config.firestoreEmulatorHost && !configuredFirestores.has(firestore)) {
    const emulator = splitHostAndPort(config.firestoreEmulatorHost);
    connectFirestoreEmulator(firestore, emulator.host, emulator.port);
    configuredFirestores.add(firestore);
  }

  return firestore;
}

export function createClientAuth({
  app = null,
  config = readFirebaseRuntimeEnv()
} = {}) {
  const resolvedApp = app || createFirebaseClientApp({ config });
  const auth = getAuth(resolvedApp);

  if (config.useEmulator && config.authEmulatorHost && !configuredAuths.has(auth)) {
    connectAuthEmulator(auth, `http://${config.authEmulatorHost}`, {
      disableWarnings: true
    });
    configuredAuths.add(auth);
  }

  return auth;
}

export function createClientStorage({
  app = null,
  config = readFirebaseRuntimeEnv()
} = {}) {
  const resolvedApp = app || createFirebaseClientApp({ config });
  const storage = getStorage(resolvedApp);

  if (config.useEmulator && config.storageEmulatorHost && !configuredStorages.has(storage)) {
    const emulator = splitHostAndPort(config.storageEmulatorHost);
    connectStorageEmulator(storage, emulator.host, emulator.port);
    configuredStorages.add(storage);
  }

  return storage;
}

function assertClientRuntimeConfig(config) {
  if (!config.projectId) {
    throw new Error("DeskPilot needs DESKPILOT_FIREBASE_PROJECT_ID before it can create a Firebase app.");
  }

  if (!config.apiKey) {
    throw new Error("DeskPilot needs DESKPILOT_FIREBASE_API_KEY before it can create a Firebase app.");
  }

  if (!config.appId) {
    throw new Error("DeskPilot needs DESKPILOT_FIREBASE_APP_ID before it can create a Firebase app.");
  }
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

function splitHostAndPort(input) {
  const [host = "127.0.0.1", rawPort = "8080"] = String(input).split(":");
  const port = Number(rawPort);

  if (!Number.isInteger(port) || port < 1) {
    throw new Error(`Invalid Firestore emulator host: ${input}`);
  }

  return {
    host,
    port
  };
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
