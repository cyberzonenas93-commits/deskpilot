export type AuthShellState = "signed_out" | "loading" | "signed_in" | "auth_error";

export interface WebAccountShellSummary {
  displayName?: string;
  label?: string;
  plan?: string;
  deviceCount?: number;
  activeSessionCount?: number;
  queueDepth?: number;
}

export declare function renderAuthShell(input: {
  state: AuthShellState;
  account?: WebAccountShellSummary | null;
  errorMessage?: string;
  viewport?: "mobile" | "wide";
}): string;

export declare function createWebUserFacingError(input: {
  source: "auth" | "sync" | "signaling";
  error: unknown;
}): {
  kind: "success" | "info" | "warning" | "error";
  title: string;
  message: string;
  nextStep: string | null;
  details: string[];
};

export declare function renderUserFacingErrorPage(input: {
  source: "auth" | "sync" | "signaling";
  error: unknown;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderAccountHome(input: {
  account?: WebAccountShellSummary | null;
  viewport?: "mobile" | "wide";
}): string;

export declare function loadWebAccountSnapshot(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
}): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;

export declare function renderAccountHomeFromFirestore(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
  viewport?: "mobile" | "wide";
}): Promise<string>;

export interface WebDeviceSummary {
  deviceId: string;
  platform: "web" | "mac" | "windows";
  label: string;
  status: "online" | "offline" | "connecting" | "needs_attention";
  lastHeartbeatAt?: string | null;
  updatedAt: string;
}

export interface WebSessionSummary {
  sessionId: string;
  ownerUid?: string | null;
  deviceId: string;
  queueItemId?: string | null;
  status: "pending" | "ready" | "active" | "reconnecting" | "completed" | "failed" | "cancelled";
  mode: "prompt" | "remote_control" | "hybrid";
  title: string;
  previewMessage: string;
  captureState?: "starting" | "live" | "degraded" | "permission_blocked" | "view_only" | "paused" | "stopped" | null;
  controlState?: "ready" | "reconnecting" | "control_ready" | "keyboard_only" | "permission_blocked" | "view_only" | "paused" | null;
  qualityLabel?: "balanced" | "limited" | "recovering" | "stopped" | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  lastSignalAt?: string | null;
  updatedAt: string;
}

export interface WebQueueItemSummary {
  queueItemId: string;
  deviceId: string;
  sessionId?: string | null;
  status: "queued" | "claimed" | "in_progress" | "waiting_on_owner" | "completed" | "failed" | "cancelled";
  summary: string;
  errorCode?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt?: string | null;
}

export interface WebUploadSummary {
  uploadId: string;
  ownerUid?: string | null;
  deviceId: string;
  sessionId?: string | null;
  queueItemId?: string | null;
  uploadKind: "upload" | "artifact";
  displayName?: string | null;
  path: string;
  contentType?: string | null;
  sizeBytes?: number | null;
  status: "pending" | "uploading" | "available" | "failed" | "cancelled";
  errorCode?: string | null;
  errorMessage?: string | null;
  createdAt?: string | null;
  updatedAt: string;
}

export interface WebSyncSnapshot {
  accountId?: string;
  account?: WebAccountShellSummary | null;
  devices: WebDeviceSummary[];
  queueItems?: WebQueueItemSummary[];
  sessions?: WebSessionSummary[];
  uploads?: WebUploadSummary[];
  lastSyncedAt?: string | null;
  syncStatus?: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep?: string | null;
  };
}

export declare function renderDevicesPage(input: {
  syncSnapshot: WebSyncSnapshot;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderDevicesPageFromSyncEngine(
  syncEngine: { getSnapshot(): WebSyncSnapshot },
  options?: { viewport?: "mobile" | "wide" }
): string;

export declare function renderDevicesPageFromFirestore(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
  viewport?: "mobile" | "wide";
}): Promise<string>;

export declare function renderDeviceDetailShell(input: {
  deviceId?: string | null;
  syncSnapshot: WebSyncSnapshot;
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderDeviceDetailFromSyncEngine(
  syncEngine: { getSnapshot(): WebSyncSnapshot },
  options?: {
    deviceId?: string | null;
    permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
    viewport?: "mobile" | "wide";
  }
): string;

export declare function renderDeviceDetailFromFirestore(input: {
  accountId: string;
  deviceId?: string | null;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): Promise<string>;

export declare function createWebPromptRequestEnvelope(input: {
  accountId: string;
  deviceId: string;
  queueItemId?: string | null;
  prompt: string;
  mode?: "guided" | "quick_reply" | "handoff";
  messageId?: string;
  createdAt?: string;
}): Record<string, unknown>;

export declare function createWebPromptResponseEnvelope(input: {
  accountId: string;
  deviceId: string;
  sessionId?: string | null;
  responseText: string;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details?: string[];
  };
  messageId?: string;
  createdAt?: string;
}): Record<string, unknown>;

export declare function submitWebPrompt(input: {
  requestEnvelope: Record<string, unknown> | string;
  firestore?: import("firebase/firestore").Firestore | null;
  persistPromptRequest?: ((input: {
    request: Record<string, unknown>;
    firestore?: import("firebase/firestore").Firestore | null;
    now?: () => string;
  }) => Promise<{
    queueItemId: string;
    commandId: string;
    queueItem: Record<string, unknown>;
    command: Record<string, unknown>;
  }>) | null;
  now?: () => string;
}): Promise<{
  queueItemId: string;
  commandId: string;
  queueItem: Record<string, unknown>;
  command: Record<string, unknown>;
  requestEnvelope: Record<string, unknown>;
}>;

export declare function renderPromptUi(input: {
  state: "compose" | "submitting" | "result";
  requestEnvelope: Record<string, unknown> | string;
  responseEnvelope?: Record<string, unknown> | string | null;
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderPromptUiFromSyncSnapshot(input: {
  requestEnvelope: Record<string, unknown> | string;
  syncSnapshot: WebSyncSnapshot;
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderPromptUiFromFirestore(input: {
  accountId: string;
  requestEnvelope: Record<string, unknown> | string;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): Promise<string>;

export declare function renderPermissionsNotice(input: {
  platform?: "web" | "mac" | "windows";
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
}): string;

export declare function startWebRemoteSession(input: {
  signalingService?: {
    joinSession(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
      mode?: string;
    }): Record<string, unknown>;
    joinPersistedSession?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
      mode?: string;
    }): Promise<Record<string, unknown>>;
  };
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  sessionId: string;
  mode?: string;
}): Promise<Record<string, unknown>>;

export declare function startWebRemoteSessionWithSync(input: {
  syncEngine: {
    getSnapshot(): Record<string, unknown>;
    applyRemoteSnapshot(input: {
      account?: Record<string, unknown> | null;
      devices?: WebDeviceSummary[];
      queueItems?: Record<string, unknown>[];
      sessions?: WebSessionSummary[];
      uploads?: WebUploadSummary[];
      receivedAt?: string;
    }): Record<string, unknown>;
    noteFailure(message?: string): Record<string, unknown>;
  };
  signalingService?: {
    joinSession(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
      mode?: string;
    }): Record<string, unknown>;
    getAccountSnapshot(accountId: string): {
      account?: Record<string, unknown> | null;
      devices?: WebDeviceSummary[];
      queueItems?: Record<string, unknown>[];
      sessions?: WebSessionSummary[];
      uploads?: WebUploadSummary[];
      lastSyncedAt?: string | null;
    };
    joinPersistedSession?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
      mode?: string;
    }): Promise<Record<string, unknown>>;
  };
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  sessionId: string;
  mode?: string;
}): Promise<{
  joinResult: Record<string, unknown>;
  syncSnapshot: Record<string, unknown>;
}>;

export declare function refreshWebSessionSync(input: {
  syncEngine: {
    applyRemoteSnapshot(input: {
      account?: Record<string, unknown> | null;
      devices?: WebDeviceSummary[];
      queueItems?: Record<string, unknown>[];
      sessions?: WebSessionSummary[];
      uploads?: WebUploadSummary[];
      receivedAt?: string;
    }): Record<string, unknown>;
  };
  signalingService: {
    getAccountSnapshot(accountId: string): {
      account?: Record<string, unknown> | null;
      devices?: WebDeviceSummary[];
      queueItems?: Record<string, unknown>[];
      sessions?: WebSessionSummary[];
      uploads?: WebUploadSummary[];
      lastSyncedAt?: string | null;
    };
  };
  accountId: string;
}): Record<string, unknown>;

export declare function renderRemoteSessionShell(input: {
  joinResult: {
    ok: boolean;
    result: {
      title: string;
      message: string;
      nextStep: string;
    };
    session: {
      accountId: string;
      deviceId: string;
      sessionId: string;
    };
  };
  sessionState?: "active" | "reconnecting";
  captureState?: "starting" | "live" | "degraded" | "permission_blocked" | "view_only" | "paused" | "stopped" | null;
  controlState?: "ready" | "reconnecting" | "control_ready" | "keyboard_only" | "permission_blocked" | "view_only" | "paused" | null;
  qualityLabel?: "balanced" | "limited" | "recovering" | "stopped" | null;
  devicePlatform?: "web" | "mac" | "windows";
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderRemoteControlScreen(input: {
  joinResult: {
    ok: boolean;
    result: {
      title: string;
      message: string;
      nextStep: string;
    };
    session: {
      accountId: string;
      sessionId: string;
      deviceId: string;
    };
  };
  controlState?: "ready" | "reconnecting" | "control_ready" | "keyboard_only" | "permission_blocked" | "view_only" | "paused";
  captureState?: "starting" | "live" | "degraded" | "permission_blocked" | "view_only" | "paused" | "stopped" | null;
  qualityLabel?: "balanced" | "limited" | "recovering" | "stopped" | null;
  previewMessage?: string | null;
  devicePlatform?: "web" | "mac" | "windows";
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderRemoteSessionFromSyncEngine(
  syncEngine: {
    getSnapshot(): {
      accountId?: string;
      sessions?: WebSessionSummary[];
      uploads?: WebUploadSummary[];
    };
  },
  options?: {
    sessionId?: string | null;
    devicePlatform?: "web" | "mac" | "windows";
    permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
    viewport?: "mobile" | "wide";
  }
): string;

export declare function renderRemoteSessionFromFirestore(input: {
  accountId: string;
  sessionId?: string | null;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
  devicePlatform?: "web" | "mac" | "windows" | null;
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): Promise<string>;

export declare function renderRemoteControlFromSyncEngine(
  syncEngine: {
    getSnapshot(): {
      accountId?: string;
      sessions?: WebSessionSummary[];
      uploads?: WebUploadSummary[];
    };
  },
  options?: {
    sessionId?: string | null;
    devicePlatform?: "web" | "mac" | "windows";
    permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
    viewport?: "mobile" | "wide";
  }
): string;

export declare function renderRemoteControlFromFirestore(input: {
  accountId: string;
  sessionId?: string | null;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
  devicePlatform?: "web" | "mac" | "windows" | null;
  permissionChecks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  viewport?: "mobile" | "wide";
}): Promise<string>;

export declare function renderSessionHistory(input: {
  syncSnapshot: WebSyncSnapshot;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderSessionHistoryFromFirestore(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
  viewport?: "mobile" | "wide";
}): Promise<string>;

export declare function renderPlainEnglishFeed(input: {
  syncSnapshot: WebSyncSnapshot;
  viewport?: "mobile" | "wide";
}): string;

export declare function renderPlainEnglishFeedFromFirestore(input: {
  accountId: string;
  firestore?: import("firebase/firestore").Firestore | null;
  sync?: {
    syncOnce(): Promise<WebSyncSnapshot & { account?: WebAccountShellSummary | null }>;
  } | null;
  viewport?: "mobile" | "wide";
}): Promise<string>;
