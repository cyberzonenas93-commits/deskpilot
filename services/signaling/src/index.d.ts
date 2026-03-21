export interface HealthResponse {
  ok: true;
  service: "deskpilot-signaling";
  protocolVersion: string;
  time: string;
  accountCount: number;
  sessionCount: number;
}

export interface JoinSessionResult {
  ok: boolean;
  statusCode: number;
  result: {
    title: string;
    message: string;
    nextStep: string;
  };
  session?: {
    accountId: string;
    deviceId: string;
    sessionId: string;
    mode: string;
    joinedAt: string;
  };
  syncStatus?: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
}

export interface SignalingService {
  health(): HealthResponse;
  joinSession(input: {
    authenticatedAccountId: string | null;
    accountId: string;
    deviceId: string;
    sessionId: string;
    mode?: string;
  }): JoinSessionResult;
  joinPersistedSession(input: {
    authenticatedAccountId: string | null;
    accountId: string;
    deviceId: string;
    sessionId: string;
    mode?: string;
  }): Promise<JoinSessionResult>;
  announceStream(input: {
    authenticatedAccountId: string | null;
    accountId: string;
    deviceId: string;
    sessionId: string;
  }): JoinSessionResult;
  announcePersistedStream(input: {
    authenticatedAccountId: string | null;
    accountId: string;
    deviceId: string;
    sessionId: string;
  }): Promise<JoinSessionResult>;
  stopStream(input: {
    authenticatedAccountId: string | null;
    accountId: string;
    sessionId: string;
  }): JoinSessionResult;
  stopPersistedStream(input: {
    authenticatedAccountId: string | null;
    accountId: string;
    sessionId: string;
  }): Promise<JoinSessionResult>;
  disconnectStream(input: {
    accountId: string;
    sessionId: string;
  }): JoinSessionResult;
  disconnectPersistedStream(input: {
    accountId: string;
    sessionId: string;
  }): Promise<JoinSessionResult>;
  sweepStaleSessions(input?: {
    accountId?: string | null;
    staleAfterMs?: number;
  }): Promise<{
    sweptCount: number;
    failedCount: number;
    sessions: Record<string, unknown>[];
  }>;
  createServer(): import("node:http").Server;
  start(input?: { port?: number; host?: string }): Promise<{
    server: import("node:http").Server;
    host: string;
    port: number;
    close(): Promise<void>;
  }>;
  getAccountSnapshot(accountId: string): Record<string, unknown>;
  getSessionCount(): number;
}

export interface FirebaseAdminRuntimeConfig {
  firestoreEmulatorHost: string | null;
  projectId: string | null;
  useEmulator: boolean;
}

export declare function createSignalingService(input?: {
  createAccountSyncEngine?: (input: { accountId: string }) => {
    getSnapshot(): Record<string, unknown>;
    upsertLocalSession(session: Record<string, unknown>): Record<string, unknown>;
    noteRetry(reason?: string): Record<string, unknown>;
    noteFailure(reason?: string): Record<string, unknown>;
  };
  firestore?: import("firebase-admin/firestore").Firestore | null;
  loadPersistedSession?: ((input: {
    accountId: string;
    sessionId: string;
  }) => Promise<Record<string, unknown> | null> | Record<string, unknown> | null) | null;
  persistSession?: ((input: {
    accountId: string;
    sessionId: string;
    session: Record<string, unknown>;
  }) => Promise<void> | void) | null;
  now?: () => string;
}): SignalingService;

export declare function mapSignalingFailure(error: unknown): {
  title: string;
  message: string;
  nextStep: string;
};

export declare function readFirebaseAdminRuntimeEnv(input?: {
  env?: Record<string, string | undefined>;
  overrides?: Partial<FirebaseAdminRuntimeConfig>;
}): FirebaseAdminRuntimeConfig;

export declare function createFirebaseAdminApp(input?: {
  config?: FirebaseAdminRuntimeConfig;
  appName?: string;
}): import("firebase-admin/app").App;

export declare function createAdminFirestore(input?: {
  app?: import("firebase-admin/app").App | null;
  config?: FirebaseAdminRuntimeConfig;
}): import("firebase-admin/firestore").Firestore;
