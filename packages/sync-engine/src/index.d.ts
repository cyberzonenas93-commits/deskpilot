export interface PlainEnglishResult {
  kind: "success" | "info" | "warning" | "error";
  title: string;
  message: string;
  nextStep: string | null;
  details: string[];
}

export interface FirebaseRuntimeConfig {
  apiKey: string | null;
  authDomain: string | null;
  authEmulatorHost?: string | null;
  authEmulatorPort?: number | null;
  appId: string | null;
  firestoreEmulatorHost: string | null;
  firestoreEmulatorPort: number | null;
  messagingSenderId: string | null;
  projectId: string | null;
  storageEmulatorHost?: string | null;
  storageEmulatorPort?: number | null;
  storageBucket: string | null;
  useEmulator: boolean;
}

export interface FirestoreAccountLoaders {
  loadUser(): Promise<Record<string, unknown> | null>;
  loadAccount(): Promise<Record<string, unknown> | null>;
  loadDevices(): Promise<DeviceSummary[]>;
  loadQueueItems(): Promise<QueueItemSummary[]>;
  loadSessions(): Promise<SessionSummary[]>;
  loadUploads(): Promise<UploadSummary[]>;
  subscribe(onChange: () => void, onError?: (error: unknown) => void): () => void;
}

export interface AccountSummary {
  accountId: string;
  ownerUid: string;
  label: string;
  plan: string;
  email: string;
  displayName: string;
  deviceCount: number;
  activeSessionCount: number;
  queueDepth: number;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceSummary {
  deviceId: string;
  ownerUid: string;
  platform: "web" | "mac" | "windows";
  label: string;
  agentVersion: string;
  status: "online" | "offline" | "connecting" | "needs_attention";
  preferredPromptMode: "guided" | "quick_reply" | "handoff" | null;
  currentQueueItemId: string | null;
  currentSessionId: string | null;
  online: boolean;
  lastHeartbeatAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QueueItemSummary {
  queueItemId: string;
  ownerUid: string;
  requesterUid: string;
  deviceId: string;
  sessionId: string | null;
  status:
    | "queued"
    | "claimed"
    | "in_progress"
    | "waiting_on_owner"
    | "completed"
    | "failed"
    | "cancelled";
  priority: number;
  summary: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  claimedAt: string | null;
  closedAt: string | null;
  claimLeaseUntil: string | null;
}

export interface SessionSummary {
  sessionId: string;
  ownerUid: string;
  queueItemId: string | null;
  deviceId: string;
  status: "pending" | "ready" | "active" | "reconnecting" | "completed" | "failed" | "cancelled";
  mode: "prompt" | "remote_control" | "hybrid";
  title: string;
  previewMessage: string;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  endedAt: string | null;
  lastSignalAt: string | null;
  updatedAt: string;
}

export interface UploadSummary {
  uploadId: string;
  ownerUid: string;
  deviceId: string;
  sessionId: string | null;
  queueItemId: string | null;
  uploadKind: "upload" | "artifact";
  displayName: string;
  path: string;
  contentType: string;
  sizeBytes: number;
  status: "pending" | "uploading" | "available" | "failed" | "cancelled";
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DownloadTarget {
  uploadId: string;
  displayName: string;
  path: string;
  contentType: string;
  deviceId: string | null;
  queueItemId: string | null;
  sessionId: string | null;
  uploadKind: "upload" | "artifact";
}

export interface SyncSnapshot {
  accountId: string;
  account: AccountSummary | null;
  devices: DeviceSummary[];
  queueItems: QueueItemSummary[];
  sessions: SessionSummary[];
  uploads: UploadSummary[];
  lastProtocolMessageId: string | null;
  lastProtocolKind: string | null;
  lastSyncedAt: string | null;
  retryCount: number;
  syncStatus: PlainEnglishResult;
}

export interface SyncEngine {
  getSnapshot(): SyncSnapshot;
  applyRemoteSnapshot(input: {
    account?: AccountSummary | null;
    devices?: DeviceSummary[];
    queueItems?: QueueItemSummary[];
    sessions?: SessionSummary[];
    uploads?: UploadSummary[];
    receivedAt?: string;
  }): SyncSnapshot;
  upsertLocalDevice(device: DeviceSummary): SyncSnapshot;
  upsertLocalQueueItem(queueItem: QueueItemSummary): SyncSnapshot;
  upsertLocalSession(session: SessionSummary): SyncSnapshot;
  upsertLocalUpload(upload: UploadSummary): SyncSnapshot;
  noteRetry(reason?: string): SyncSnapshot;
  noteFailure(message?: string): SyncSnapshot;
  applyProtocolEnvelope(input: string | Record<string, unknown>): Record<string, unknown>;
}

export interface FirestoreAccountSync {
  getSnapshot(): SyncSnapshot;
  syncOnce(): Promise<SyncSnapshot>;
  subscribe(listener: (snapshot: SyncSnapshot) => void): () => void;
  start(): () => void;
  stop(): void;
}

export interface FirestoreDeviceWriterInput {
  accountId: string;
  device: DeviceSummary;
  firestore?: import("firebase/firestore").Firestore | null;
  writeDevice?: ((device: DeviceSummary) => Promise<void>) | null;
}

export interface PersistedPromptQueueWrite {
  queueItemId: string;
  commandId: string;
  queueItem: QueueItemSummary;
  command: {
    ownerUid: string;
    deviceId: string;
    commandType: "run_prompt";
    status: "queued";
    payload: {
      prompt: string;
      mode: "guided" | "quick_reply" | "handoff";
      queueItemId: string;
      messageId: string;
    };
    createdAt: string;
    updatedAt: string;
    errorCode: string | null;
    errorMessage: string | null;
  };
}

export interface QueueItemEventSummary {
  ownerUid: string;
  queueItemId: string;
  eventType: string;
  message: string;
  severity: "info" | "success" | "warning" | "error";
  createdAt: string;
}

export declare function createSyncEngine(input: { accountId: string }): SyncEngine;

export declare function mapSyncFailure(error: unknown): PlainEnglishResult;

export declare function readFirebaseRuntimeEnv(input?: {
  env?: Record<string, string | undefined>;
  overrides?: Partial<FirebaseRuntimeConfig>;
}): FirebaseRuntimeConfig;

export declare function createFirebaseClientApp(input?: {
  config?: FirebaseRuntimeConfig;
  appName?: string;
}): import("firebase/app").FirebaseApp;

export declare function createClientAuth(input?: {
  app?: import("firebase/app").FirebaseApp | null;
  config?: FirebaseRuntimeConfig;
}): import("firebase/auth").Auth;

export declare function createClientFirestore(input?: {
  app?: import("firebase/app").FirebaseApp | null;
  config?: FirebaseRuntimeConfig;
}): import("firebase/firestore").Firestore;

export declare function createClientStorage(input?: {
  app?: import("firebase/app").FirebaseApp | null;
  config?: FirebaseRuntimeConfig;
}): import("firebase/storage").FirebaseStorage;

export declare function readFirestoreAccountSnapshot(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore;
  loaders?: FirestoreAccountLoaders;
}): Promise<{
  account: AccountSummary | null;
  devices: DeviceSummary[];
  queueItems: QueueItemSummary[];
  sessions: SessionSummary[];
  uploads: UploadSummary[];
}>;

export declare function createFirestoreAccountSync(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore;
  loaders?: FirestoreAccountLoaders;
  syncEngine?: SyncEngine;
  now?: () => string;
}): FirestoreAccountSync;

export declare function upsertFirestoreDevice(input: FirestoreDeviceWriterInput): Promise<DeviceSummary>;

export declare function ensureFirestoreAccountBootstrap(input: {
  accountId: string;
  user?: {
    email?: string | null;
    displayName?: string | null;
    photoUrl?: string | null;
    photoURL?: string | null;
  } | null;
  firestore?: import("firebase/firestore").Firestore | null;
  writeUser?: ((userRecord: {
    ownerUid: string;
    email: string;
    displayName: string;
    photoUrl: string;
    createdAt: string;
    updatedAt: string;
  }) => Promise<void>) | null;
  writeAccount?: ((accountRecord: {
    ownerUid: string;
    label: string;
    plan: string;
    createdAt: string;
    updatedAt: string;
  }) => Promise<void>) | null;
  writeSettings?: ((settingsRecord: {
    ownerUid: string;
    defaultPromptMode: string;
    promptTone: string;
    permissionsNoticeAccepted: boolean;
    createdAt: string;
    updatedAt: string;
  }) => Promise<void>) | null;
  now?: () => string;
}): Promise<{
  userRecord: {
    ownerUid: string;
    email: string;
    displayName: string;
    photoUrl: string;
    createdAt: string;
    updatedAt: string;
  };
  accountRecord: {
    ownerUid: string;
    label: string;
    plan: string;
    createdAt: string;
    updatedAt: string;
  };
  settingsRecord: {
    ownerUid: string;
    defaultPromptMode: string;
    promptTone: string;
    permissionsNoticeAccepted: boolean;
    createdAt: string;
    updatedAt: string;
  };
}>;

export declare function queuePromptRequest(input: {
  request: string | Record<string, unknown>;
  firestore?: import("firebase/firestore").Firestore | null;
  queueItemId?: string | null;
  commandId?: string | null;
  writeQueueItem?: ((queueItem: QueueItemSummary) => Promise<void>) | null;
  writeCommand?: ((command: PersistedPromptQueueWrite["command"]) => Promise<void>) | null;
  now?: () => string;
}): Promise<PersistedPromptQueueWrite>;

export declare function readFirestoreQueuedPromptItems(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  loaders?: FirestoreAccountLoaders | null;
  statuses?: QueueItemSummary["status"][];
  deviceId?: string | null;
  limit?: number;
}): Promise<QueueItemSummary[]>;

export declare function hasActiveQueueClaimLease(
  queueItem: QueueItemSummary,
  asOf: string
): boolean;

export declare function isQueueItemClaimable(
  queueItem: QueueItemSummary,
  asOf?: string,
  expectedStatuses?: QueueItemSummary["status"][]
): boolean;

export declare function createClaimedQueueItem(input: {
  queueItem: QueueItemSummary;
  claimedAt?: string;
  leaseMinutes?: number;
}): QueueItemSummary;

export declare function claimFirestoreQueueItem(input: {
  accountId: string;
  queueItemId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  claimQueueItem?: ((input: {
    accountId: string;
    queueItemId: string;
    expectedStatuses: QueueItemSummary["status"][];
    leaseMinutes: number;
    claimedAt: string;
  }) => Promise<QueueItemSummary | null>) | null;
  expectedStatuses?: QueueItemSummary["status"][];
  leaseMinutes?: number;
  now?: () => string;
}): Promise<QueueItemSummary | null>;

export declare function isStaleQueueClaim(
  queueItem: QueueItemSummary,
  asOf?: string,
  staleAfterMs?: number
): boolean;

export declare function sweepStaleQueueClaims(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  loaders?: FirestoreAccountLoaders | null;
  writeQueueItem?: ((queueItem: QueueItemSummary) => Promise<void>) | null;
  staleAfterMs?: number;
  now?: () => string;
}): Promise<{
  repairedCount: number;
  queueItems: QueueItemSummary[];
}>;

export declare function writeFirestoreQueueItem(input: {
  accountId: string;
  queueItem: QueueItemSummary;
  firestore?: import("firebase/firestore").Firestore | null;
  writeQueueItem?: ((queueItem: QueueItemSummary) => Promise<void>) | null;
}): Promise<QueueItemSummary>;

export declare function appendFirestoreQueueItemEvent(input: {
  accountId: string;
  queueItemId: string;
  event: {
    eventType: string;
    message: string;
    severity?: "info" | "success" | "warning" | "error";
    createdAt?: string;
  };
  eventId?: string | null;
  firestore?: import("firebase/firestore").Firestore | null;
  writeEvent?: ((event: QueueItemEventSummary) => Promise<void>) | null;
}): Promise<QueueItemEventSummary>;

export declare function createOwnerUploadPlan(input: {
  accountId: string;
  deviceId: string;
  fileName: string;
  contentType?: string;
  sizeBytes?: number;
  sessionId?: string | null;
  queueItemId?: string | null;
  uploadId?: string | null;
  now?: () => string;
}): {
  uploadId: string;
  path: string;
  upload: UploadSummary;
};

export declare function resolveOwnerDownloadTarget(input: {
  accountId: string;
  upload: UploadSummary;
}): DownloadTarget;

export declare function isStaleDevicePresence(
  device: DeviceSummary,
  asOf?: string,
  staleAfterMs?: number
): boolean;

export declare function sweepStaleDevicePresence(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  loaders?: FirestoreAccountLoaders | null;
  readDevices?: ((input: { accountId: string }) => Promise<DeviceSummary[]>) | null;
  writeDevice?: ((device: DeviceSummary) => Promise<void>) | null;
  staleAfterMs?: number;
  now?: () => string;
}): Promise<{
  cleanedCount: number;
  devices: DeviceSummary[];
}>;

export declare function writeFirestoreUpload(input: {
  accountId: string;
  upload: UploadSummary;
  firestore?: import("firebase/firestore").Firestore | null;
  writeUpload?: ((upload: UploadSummary) => Promise<void>) | null;
}): Promise<UploadSummary>;
