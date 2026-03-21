export interface WindowsHostAccountSummary {
  accountId?: string;
  label?: string;
  displayName?: string;
  email?: string;
}

export interface WindowsHostDeviceSummary {
  deviceId?: string;
  label?: string;
  status?: string;
}

export declare function renderWindowsHostShell(input?: {
  state?: "first_launch" | "signed_in";
  account?: WindowsHostAccountSummary | null;
  device?: WindowsHostDeviceSummary | null;
}): string;

export declare function createWindowsHostBootEnvelope(input: {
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
      platform: "windows";
      hostState: "shell_ready";
    };
  };
};

export interface WindowsHostRegistrationResult {
  status: "registered" | "refreshed" | "heartbeat" | "retrying" | "blocked" | "duplicate";
  device: {
    deviceId: string;
    ownerUid: string;
    platform: "windows";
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

export declare function registerWindowsHost(input: {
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
    noteFailure(message?: string): Record<string, unknown>;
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
    device: WindowsHostRegistrationResult["device"];
  }) => Promise<void>) | null;
  now?: () => string;
}): Promise<WindowsHostRegistrationResult>;

export declare function syncWindowsHostPresence(input: {
  syncEngine: {
    getSnapshot(): {
      accountId: string;
      devices: Array<{
        deviceId: string;
        ownerUid: string;
        currentQueueItemId?: string | null;
        currentSessionId?: string | null;
        lastHeartbeatAt?: string | null;
        createdAt?: string;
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
    device: WindowsHostRegistrationResult["device"];
  }) => Promise<void>) | null;
  lifecycle?: "start" | "heartbeat";
  now?: () => string;
}): Promise<WindowsHostRegistrationResult>;

export declare function createWindowsHostPresenceRuntime(input: {
  syncEngine: {
    getSnapshot(): {
      accountId: string;
      devices: Array<{
        deviceId: string;
        ownerUid: string;
        currentQueueItemId?: string | null;
        currentSessionId?: string | null;
        lastHeartbeatAt?: string | null;
        createdAt?: string;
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
    device: WindowsHostRegistrationResult["device"];
  }) => Promise<void>) | null;
  now?: () => string;
}): {
  getState(): WindowsHostRegistrationResult | null;
  start(): Promise<WindowsHostRegistrationResult>;
  heartbeat(input?: {
    currentQueueItemId?: string | null;
    currentSessionId?: string | null;
  }): Promise<WindowsHostRegistrationResult>;
  handleDisconnect(input?: {
    currentQueueItemId?: string | null;
    currentSessionId?: string | null;
  }): WindowsHostRegistrationResult;
};

export declare function renderWindowsHostRegistration(input: {
  account?: WindowsHostAccountSummary | null;
  registration?: WindowsHostRegistrationResult | null;
}): string;

export interface WindowsStreamState {
  state: "active" | "stopped" | "reconnecting";
  ok: boolean;
  session: Record<string, unknown> | null;
  presence?: WindowsHostRegistrationResult | null;
  syncStatus: Record<string, unknown> | null;
  result: {
    kind: "success" | "info" | "warning" | "error";
    title: string;
    message: string;
    nextStep: string | null;
    details: string[];
  };
}

export declare function startWindowsScreenStream(input: {
  signalingService?: {
    announceStream(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
    }): Record<string, unknown>;
    announcePersistedStream?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
  };
  presenceRuntime?: {
    heartbeat(input?: {
      currentQueueItemId?: string | null;
      currentSessionId?: string | null;
    }): Promise<WindowsHostRegistrationResult>;
  } | null;
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  sessionId: string;
}): Promise<WindowsStreamState>;

export declare function stopWindowsScreenStream(input: {
  signalingService?: {
    stopStream(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      sessionId: string;
    }): Record<string, unknown>;
    stopPersistedStream?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
  };
  presenceRuntime?: {
    heartbeat(input?: {
      currentQueueItemId?: string | null;
      currentSessionId?: string | null;
    }): Promise<WindowsHostRegistrationResult>;
  } | null;
  authenticatedAccountId: string | null;
  accountId: string;
  sessionId: string;
}): Promise<WindowsStreamState>;

export declare function handleWindowsStreamDisconnect(input: {
  signalingService?: {
    disconnectStream(input: {
      accountId: string;
      sessionId: string;
    }): Record<string, unknown>;
    disconnectPersistedStream?(input: {
      accountId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
  };
  presenceRuntime?: {
    handleDisconnect(input?: {
      currentQueueItemId?: string | null;
      currentSessionId?: string | null;
    }): WindowsHostRegistrationResult;
  } | null;
  accountId: string;
  sessionId: string;
}): Promise<WindowsStreamState>;

export declare function createWindowsLiveSessionRuntime(input: {
  signalingService?: {
    announceStream(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
    }): Record<string, unknown>;
    announcePersistedStream?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      deviceId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
    stopStream(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      sessionId: string;
    }): Record<string, unknown>;
    stopPersistedStream?(input: {
      authenticatedAccountId: string | null;
      accountId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
    disconnectStream(input: {
      accountId: string;
      sessionId: string;
    }): Record<string, unknown>;
    disconnectPersistedStream?(input: {
      accountId: string;
      sessionId: string;
    }): Promise<Record<string, unknown>>;
  };
  presenceRuntime?: {
    heartbeat(input?: {
      currentQueueItemId?: string | null;
      currentSessionId?: string | null;
    }): Promise<WindowsHostRegistrationResult>;
    handleDisconnect(input?: {
      currentQueueItemId?: string | null;
      currentSessionId?: string | null;
    }): WindowsHostRegistrationResult;
  } | null;
  authenticatedAccountId: string | null;
  accountId: string;
  deviceId: string;
  sessionId: string;
}): {
  getState(): WindowsStreamState | null;
  start(): Promise<WindowsStreamState>;
  reconnect(): Promise<WindowsStreamState>;
  stop(): Promise<WindowsStreamState>;
};

export declare function renderWindowsStreamingShell(input: {
  account?: WindowsHostAccountSummary | null;
  device?: WindowsHostDeviceSummary | null;
  streamState?: WindowsStreamState | null;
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

export declare function evaluateWindowsBrowsePath(input: {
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

export declare function createWindowsUploadTarget(input: {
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

export declare function persistWindowsUploadMetadata(input: {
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

export declare function createWindowsArtifactPath(input: {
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

export declare function persistWindowsArtifactMetadata(input: {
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

export declare function createWindowsDesktopShellApp(input?: {
  stage?: string | null;
  account?: WindowsHostAccountSummary | null;
  auth?: {
    state?: string | null;
    mode?: string | null;
    email?: string | null;
    linkCode?: string | null;
  } | null;
  onboarding?: {
    deviceName?: string | null;
  } | null;
  device?: WindowsHostDeviceSummary | null;
  registration?: {
    status?: string | null;
    device?: WindowsHostDeviceSummary | null;
  } | null;
  presence?: {
    status?: string | null;
    device?: WindowsHostDeviceSummary | null;
  } | null;
  streamState?: WindowsStreamState | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  background?: {
    enabled?: boolean;
    startHidden?: boolean;
    previewOnly?: boolean;
  } | null;
  platform?: string;
}): {
  appId: "deskpilot.desktop.windows";
  platform: "windows";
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

export declare function renderWindowsDesktopShellApp(input?: {
  stage?: string | null;
  account?: WindowsHostAccountSummary | null;
  auth?: {
    state?: string | null;
    mode?: string | null;
    email?: string | null;
    linkCode?: string | null;
  } | null;
  onboarding?: {
    deviceName?: string | null;
  } | null;
  device?: WindowsHostDeviceSummary | null;
  registration?: {
    status?: string | null;
    device?: WindowsHostDeviceSummary | null;
  } | null;
  presence?: {
    status?: string | null;
    device?: WindowsHostDeviceSummary | null;
  } | null;
  streamState?: WindowsStreamState | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  background?: {
    enabled?: boolean;
    startHidden?: boolean;
    previewOnly?: boolean;
  } | null;
  platform?: string;
}): string;

export declare function renderWindowsDesktopWelcomeScreen(input?: {
  account?: WindowsHostAccountSummary | null;
  device?: WindowsHostDeviceSummary | null;
}): string;

export declare function renderWindowsDesktopAuthFlow(input?: {
  auth?: {
    state?: string | null;
    mode?: string | null;
    email?: string | null;
    linkCode?: string | null;
  } | null;
  account?: WindowsHostAccountSummary | null;
}): string;

export declare function renderWindowsDesktopOnboardingWizard(input?: {
  account?: WindowsHostAccountSummary | null;
  auth?: {
    state?: string | null;
  } | null;
  onboarding?: {
    deviceName?: string | null;
  } | null;
  device?: WindowsHostDeviceSummary | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  background?: {
    enabled?: boolean;
    startHidden?: boolean;
    previewOnly?: boolean;
  } | null;
  platform?: string;
}): string;

export declare function renderWindowsDesktopPermissionGuide(input?: {
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  platform?: string;
  account?: WindowsHostAccountSummary | null;
  device?: WindowsHostDeviceSummary | null;
}): string;

export declare function renderWindowsDesktopReadyState(input?: {
  account?: WindowsHostAccountSummary | null;
  device?: WindowsHostDeviceSummary | null;
  registration?: {
    status?: string | null;
    device?: WindowsHostDeviceSummary | null;
  } | null;
  presence?: {
    status?: string | null;
    device?: WindowsHostDeviceSummary | null;
  } | null;
  streamState?: WindowsStreamState | null;
  checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
  platform?: string;
}): string;

export declare function renderWindowsDesktopBackgroundMode(input?: {
  background?: {
    enabled?: boolean;
    startHidden?: boolean;
    previewOnly?: boolean;
  } | null;
  compact?: boolean;
}): string;
