export interface MacHostAccountSummary {
  accountId?: string;
  label?: string;
  displayName?: string;
  email?: string;
}

export interface MacHostDeviceSummary {
  deviceId?: string;
  label?: string;
  status?: string;
}

export interface MacHostRegistrationResult {
  status: "registered" | "refreshed" | "heartbeat" | "retrying" | "blocked" | "conflict";
  device: {
    deviceId: string;
    ownerUid: string;
    platform: "mac";
    label: string;
    agentVersion: string;
    status: string;
    preferredPromptMode: string | null;
    currentQueueItemId: string | null;
    currentSessionId: string | null;
    online: boolean;
    lastHeartbeatAt: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  syncSnapshot: Record<string, unknown>;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
}

export interface MacHostPresenceRuntime {
  getState(): MacHostRegistrationResult | null;
  start(): Promise<MacHostRegistrationResult>;
  heartbeat(input?: {
    currentQueueItemId?: string | null;
    currentSessionId?: string | null;
  }): Promise<MacHostRegistrationResult>;
  handleDisconnect(input?: {
    currentQueueItemId?: string | null;
    currentSessionId?: string | null;
  }): MacHostRegistrationResult;
}

export declare function renderMacHostShell(input: {
  state?: "first_launch" | "signed_in";
  account?: MacHostAccountSummary | null;
  device?: MacHostDeviceSummary | null;
}): string;

export declare function createMacHostBootEnvelope(input: {
  accountId: string;
  deviceId: string;
  messageId?: string;
  createdAt?: string;
}): {
  version: "1";
  kind: "command";
  messageId: string;
  accountId: string;
  deviceId: string;
  sessionId: null;
  createdAt: string;
  payload: {
    commandType: "register_device";
    summary: string;
    args: {
      platform: "mac";
      hostState: "shell_ready";
    };
  };
};

export declare function registerMacHost(input: {
  syncEngine: {
    getSnapshot(): {
      accountId: string;
      devices: Array<{
        deviceId: string;
        ownerUid: string;
        currentQueueItemId?: string | null;
        currentSessionId?: string | null;
        createdAt?: string;
      }>;
    };
    upsertLocalDevice(device: Record<string, unknown>): Record<string, unknown>;
    noteRetry(message?: string): Record<string, unknown>;
  };
  accountId: string;
  deviceId: string;
  deviceLabel: string;
  agentVersion?: string;
  preferredPromptMode?: "guided" | "quick_reply" | "handoff";
  networkState?: "online" | "offline";
  firestore?: import("firebase/firestore").Firestore | null;
  persistDevice?: ((input: {
    accountId: string;
    device: MacHostRegistrationResult["device"];
  }) => Promise<void>) | null;
  now?: () => string;
}): Promise<MacHostRegistrationResult>;

export declare function renderMacHostRegistration(input: {
  account?: MacHostAccountSummary | null;
  registration?: MacHostRegistrationResult | null;
}): string;

export declare function syncMacHostPresence(input: {
  syncEngine: {
    getSnapshot(): {
      accountId: string;
      devices: Array<{
        deviceId: string;
        ownerUid: string;
        currentQueueItemId?: string | null;
        currentSessionId?: string | null;
        createdAt?: string;
        lastHeartbeatAt?: string | null;
      }>;
    };
    upsertLocalDevice(device: Record<string, unknown>): Record<string, unknown>;
    noteRetry(message?: string): Record<string, unknown>;
    noteFailure(message?: string): Record<string, unknown>;
  };
  accountId: string;
  deviceId: string;
  deviceLabel: string;
  agentVersion?: string;
  preferredPromptMode?: "guided" | "quick_reply" | "handoff";
  currentQueueItemId?: string | null;
  currentSessionId?: string | null;
  networkState?: "online" | "offline";
  firestore?: import("firebase/firestore").Firestore | null;
  persistDevice?: ((input: {
    accountId: string;
    device: MacHostRegistrationResult["device"];
  }) => Promise<void>) | null;
  lifecycle?: "start" | "heartbeat";
  now?: () => string;
}): Promise<MacHostRegistrationResult>;

export declare function createMacHostPresenceRuntime(input: {
  syncEngine: {
    getSnapshot(): {
      accountId: string;
      devices: Array<{
        deviceId: string;
        ownerUid: string;
        currentQueueItemId?: string | null;
        currentSessionId?: string | null;
        createdAt?: string;
        lastHeartbeatAt?: string | null;
      }>;
    };
    upsertLocalDevice(device: Record<string, unknown>): Record<string, unknown>;
    noteRetry(message?: string): Record<string, unknown>;
    noteFailure(message?: string): Record<string, unknown>;
  };
  accountId: string;
  deviceId: string;
  deviceLabel: string;
  agentVersion?: string;
  preferredPromptMode?: "guided" | "quick_reply" | "handoff";
  firestore?: import("firebase/firestore").Firestore | null;
  persistDevice?: ((input: {
    accountId: string;
    device: MacHostRegistrationResult["device"];
  }) => Promise<void>) | null;
  now?: () => string;
}): MacHostPresenceRuntime;

export declare function checkMacHostPermissions(input?: {
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
}): {
  platform: "mac";
  state: "allowed" | "degraded" | "blocked";
  fullAccessEnabledByDefault: boolean;
  capabilities: Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", "allowed" | "degraded" | "blocked">;
  missingPrimary: string[];
  missingOptional: string[];
  notice: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
};

export declare function renderMacPermissionsCheck(input?: {
  account?: MacHostAccountSummary | null;
  device?: MacHostDeviceSummary | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
}): string;

export interface MacStreamState {
  state: "active" | "stopped" | "reconnecting";
  ok: boolean;
  session: Record<string, unknown> | null;
  presence?: MacHostRegistrationResult | null;
  syncStatus: Record<string, unknown> | null;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
}

export declare function startMacScreenStream(input: {
  signalingService?: {
    announcePersistedStream?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
    announceStream(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
    }): Record<string, unknown>;
  };
  presenceRuntime?: MacHostPresenceRuntime | null;
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  sessionId: string;
}): Promise<MacStreamState>;

export declare function stopMacScreenStream(input: {
  signalingService?: {
    stopPersistedStream?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
    stopStream(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      sessionId: string;
    }): Record<string, unknown>;
  };
  presenceRuntime?: MacHostPresenceRuntime | null;
  authenticatedAccountId: string | null;
  accountId: string;
  sessionId: string;
}): Promise<MacStreamState>;

export declare function handleMacStreamDisconnect(input: {
  signalingService?: {
    disconnectPersistedStream?(input: {
      accountId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
    disconnectStream(input: {
      accountId: string;
      sessionId: string;
    }): Record<string, unknown>;
  };
  presenceRuntime?: MacHostPresenceRuntime | null;
  accountId: string;
  sessionId: string;
}): Promise<MacStreamState>;

export declare function createMacLiveSessionRuntime(input: {
  signalingService?: {
    announcePersistedStream?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
    announceStream(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
    }): Record<string, unknown>;
    stopPersistedStream?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
    stopStream(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      sessionId: string;
    }): Record<string, unknown>;
    disconnectPersistedStream?(input: {
      accountId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
    disconnectStream(input: {
      accountId: string;
      sessionId: string;
    }): Record<string, unknown>;
  };
  presenceRuntime?: MacHostPresenceRuntime | null;
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  sessionId: string;
}): {
  getState(): MacStreamState | null;
  start(): Promise<MacStreamState>;
  reconnect(): Promise<MacStreamState>;
  stop(): Promise<MacStreamState>;
};

export declare function renderMacStreamingShell(input: {
  account?: MacHostAccountSummary | null;
  device?: MacHostDeviceSummary | null;
  streamState?: MacStreamState | null;
  uploads?: Array<{
    uploadId?: string;
    deviceId?: string;
    sessionId?: string | null;
    displayName?: string;
    path?: string;
    status?: string;
    updatedAt?: string;
  }>;
}): string;

export interface MacInputState {
  state: "allowed" | "blocked" | "revoked";
  ok: boolean;
  appliedEvent?: {
    action: "pointer_move" | "pointer_down" | "pointer_up" | "scroll" | "key_down" | "key_up";
    x: number | null;
    y: number | null;
    deltaX: number | null;
    deltaY: number | null;
    key: string | null;
  } | null;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
}

export declare function checkMacInputControl(input?: {
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  streamState?: MacStreamState | null;
  previousState?: "allowed" | "blocked" | "revoked" | null;
}): MacInputState;

export declare function applyMacInputEvent(input: {
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  streamState?: MacStreamState | null;
  previousInputState?: "allowed" | "blocked" | "revoked" | null;
  event: {
    action: "pointer_move" | "pointer_down" | "pointer_up" | "scroll" | "key_down" | "key_up" | string;
    x?: number | null;
    y?: number | null;
    deltaX?: number | null;
    deltaY?: number | null;
    key?: string | null;
  };
}): MacInputState;

export declare function renderMacInputControlShell(input?: {
  device?: MacHostDeviceSummary | null;
  streamState?: MacStreamState | null;
  inputState?: MacInputState | null;
}): string;

export declare function evaluateMacBrowsePath(input: {
  rootPaths?: string[];
  targetPath: string;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
}): {
  allowed: boolean;
  reason: "allowed" | "permission_blocked" | "traversal_blocked" | "path_blocked";
  normalizedPath: string | null;
  allowedRoots: string[];
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
};

export declare function createMacUploadTarget(input: {
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  relativePath: string;
}): {
  allowed: boolean;
  path: string | null;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
};

export declare function persistMacUploadMetadata(input: {
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  relativePath: string;
  uploadId?: string | null;
  queueItemId?: string | null;
  contentType?: string;
  sizeBytes?: number;
  status?: "pending" | "uploading" | "available" | "failed" | "cancelled";
  firestore?: import("firebase/firestore").Firestore | null;
  writeUpload?: ((upload: Record<string, unknown>) => Promise<void>) | null;
  now?: () => string;
}): Promise<{
  ok: boolean;
  upload: Record<string, unknown> | null;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
}>;

export declare function createMacArtifactPath(input: {
  authenticatedAccountId: string | null;
  accountId: string;
  sessionId: string;
  relativePath: string;
}): {
  allowed: boolean;
  path: string | null;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
};

export declare function persistMacArtifactMetadata(input: {
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  sessionId: string;
  queueItemId?: string | null;
  relativePath: string;
  uploadId?: string | null;
  contentType?: string;
  sizeBytes?: number;
  status?: "pending" | "uploading" | "available" | "failed" | "cancelled";
  firestore?: import("firebase/firestore").Firestore | null;
  writeUpload?: ((upload: Record<string, unknown>) => Promise<void>) | null;
  now?: () => string;
}): Promise<{
  ok: boolean;
  upload: Record<string, unknown> | null;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
}>;

export declare function createMacDesktopShellApp(input?: {
  stage?: string | null;
  account?: MacHostAccountSummary | null;
  auth?: {
    state?: string | null;
    mode?: string | null;
    email?: string | null;
    linkCode?: string | null;
  } | null;
  onboarding?: {
    deviceName?: string | null;
  } | null;
  device?: MacHostDeviceSummary | null;
  registration?: {
    status?: string | null;
    device?: MacHostDeviceSummary | null;
  } | null;
  presence?: {
    status?: string | null;
    device?: MacHostDeviceSummary | null;
  } | null;
  streamState?: MacStreamState | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  background?: {
    enabled?: boolean;
    startHidden?: boolean;
    previewOnly?: boolean;
  } | null;
  platform?: string;
}): {
  appId: "deskpilot.desktop.mac";
  platform: "mac";
  stage: string;
  window: {
    title: string;
    width: number;
    height: number;
    minWidth: number;
    minHeight: number;
  };
  tray: {
    supported: boolean;
    label: string;
    restoreAction: string;
  };
  launch: {
    closeBehavior: string;
    startHidden: boolean;
  };
  html: string;
};

export declare function renderMacDesktopShellApp(input?: {
  stage?: string | null;
  account?: MacHostAccountSummary | null;
  auth?: {
    state?: string | null;
    mode?: string | null;
    email?: string | null;
    linkCode?: string | null;
  } | null;
  onboarding?: {
    deviceName?: string | null;
  } | null;
  device?: MacHostDeviceSummary | null;
  registration?: {
    status?: string | null;
    device?: MacHostDeviceSummary | null;
  } | null;
  presence?: {
    status?: string | null;
    device?: MacHostDeviceSummary | null;
  } | null;
  streamState?: MacStreamState | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  background?: {
    enabled?: boolean;
    startHidden?: boolean;
    previewOnly?: boolean;
  } | null;
  platform?: string;
}): string;

export declare function renderMacDesktopWelcomeScreen(input?: {
  account?: MacHostAccountSummary | null;
  device?: MacHostDeviceSummary | null;
}): string;

export declare function renderMacDesktopAuthFlow(input?: {
  auth?: {
    state?: string | null;
    mode?: string | null;
    email?: string | null;
    linkCode?: string | null;
  } | null;
  account?: MacHostAccountSummary | null;
}): string;

export declare function renderMacDesktopOnboardingWizard(input?: {
  account?: MacHostAccountSummary | null;
  auth?: {
    state?: string | null;
  } | null;
  onboarding?: {
    deviceName?: string | null;
  } | null;
  device?: MacHostDeviceSummary | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  background?: {
    enabled?: boolean;
    startHidden?: boolean;
    previewOnly?: boolean;
  } | null;
}): string;

export declare function renderMacDesktopPermissionGuide(input?: {
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  platform?: string;
  account?: MacHostAccountSummary | null;
  device?: MacHostDeviceSummary | null;
}): string;

export declare function renderMacDesktopReadyState(input?: {
  account?: MacHostAccountSummary | null;
  device?: MacHostDeviceSummary | null;
  registration?: {
    status?: string | null;
    device?: MacHostDeviceSummary | null;
  } | null;
  presence?: {
    status?: string | null;
    device?: MacHostDeviceSummary | null;
  } | null;
  streamState?: MacStreamState | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
}): string;

export declare function renderMacDesktopBackgroundMode(input?: {
  background?: {
    enabled?: boolean;
    startHidden?: boolean;
    previewOnly?: boolean;
  } | null;
  compact?: boolean;
}): string;
