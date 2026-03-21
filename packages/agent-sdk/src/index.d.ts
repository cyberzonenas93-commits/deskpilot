export interface AgentTaskResult {
  kind: "success" | "info" | "warning" | "error";
  title: string;
  message: string;
  nextStep: string | null;
  details: string[];
}

export interface AgentTaskSnapshot {
  taskId: string;
  accountId: string;
  deviceId: string | null;
  commandType: string;
  summary: string;
  protocolVersion: string;
  status: "in_progress" | "completed" | "cancelled" | "failed";
  result: AgentTaskResult | null;
  cancelRequested: boolean;
  cancelReason: string | null;
  startedAt: string;
  endedAt: string | null;
  updatedAt: string;
}

export interface AgentRunner {
  getTask(taskId: string): AgentTaskSnapshot | null;
  getSnapshot(): AgentTaskSnapshot[];
  cancelTask(taskId: string, reason?: string): AgentTaskSnapshot | null;
  runTask(input: {
    taskId: string;
    accountId: string;
    deviceId?: string | null;
    commandType?: string;
    summary: string;
    checks?: Partial<Record<"screen" | "input" | "file_browser" | "clipboard" | "microphone", boolean>>;
    handler?: (context: {
      task: AgentTaskSnapshot;
      permissionCheck: Record<string, unknown>;
      isCancelled(): boolean;
      emitProtocolEvent(type: string, payload?: Record<string, unknown>): void;
    }) => Promise<unknown> | unknown;
  }): Promise<{
    task: AgentTaskSnapshot;
    result: AgentTaskResult;
    permissionCheck: Record<string, unknown> | null;
  }>;
}

export declare function createAgentRunner(input?: {
  platform?: "web" | "mac" | "windows";
  now?: () => string;
  onLifecycleEvent?: (event: Record<string, unknown>) => void;
  onPermissionEvent?: (event: Record<string, unknown>) => void;
  onProtocolEvent?: (event: Record<string, unknown>) => void;
}): AgentRunner;

export interface CodexAdapter {
  taskToCommandEnvelope(input: {
    task: AgentTaskSnapshot;
    messageId?: string;
    createdAt?: string;
  }): Record<string, unknown>;
  resultToResponseEnvelope(input: {
    task: AgentTaskSnapshot;
    result: AgentTaskResult;
    sessionId?: string | null;
    messageId?: string;
    createdAt?: string;
  }): Record<string, unknown>;
  failureToResponseEnvelope(input: {
    task: AgentTaskSnapshot;
    error: Error | string;
    sessionId?: string | null;
    messageId?: string;
    createdAt?: string;
  }): Record<string, unknown>;
}

export interface FirestoreAgentQueueExecutor {
  getSnapshot(): import("../../sync-engine/src/index.js").SyncSnapshot;
  readNextQueuedPromptWork(input?: {
    limit?: number;
    statuses?: import("../../sync-engine/src/index.js").QueueItemSummary["status"][];
  }): Promise<import("../../sync-engine/src/index.js").QueueItemSummary[]>;
  claimNextQueuedPromptWork(input?: {
    limit?: number;
  }): Promise<import("../../sync-engine/src/index.js").QueueItemSummary | null>;
  runNextQueuedPromptWork(input?: {
    handler?: (context: {
      task: AgentTaskSnapshot;
      permissionCheck: Record<string, unknown>;
      isCancelled(): boolean;
      emitProtocolEvent(type: string, payload?: Record<string, unknown>): void;
      queueItem: import("../../sync-engine/src/index.js").QueueItemSummary;
      reportProgress(input?: string | {
        message?: string;
        severity?: "info" | "success" | "warning" | "error";
      }): Promise<import("../../sync-engine/src/index.js").QueueItemSummary>;
      appendQueueEvent(input: {
        eventType?: string;
        message?: string;
        severity?: "info" | "success" | "warning" | "error";
        createdAt?: string;
      }): Promise<import("../../sync-engine/src/index.js").QueueItemEventSummary>;
      codexAdapter: CodexAdapter;
      now(): string;
    }) => Promise<unknown> | unknown;
  }): Promise<{
    ok: boolean;
    status: "idle" | AgentTaskSnapshot["status"];
    queueItem: import("../../sync-engine/src/index.js").QueueItemSummary | null;
    task: AgentTaskSnapshot | null;
    result: AgentTaskResult | null;
    permissionCheck: Record<string, unknown> | null;
    responseEnvelope: Record<string, unknown> | null;
  }>;
}

export declare function createCodexAdapter(input?: {
  now?: () => string;
}): CodexAdapter;

export declare function createFirestoreAgentQueueExecutor(input: {
  accountId: string;
  deviceId?: string | null;
  firestore?: import("firebase/firestore").Firestore | null;
  syncEngine?: import("../../sync-engine/src/index.js").SyncEngine;
  agentRunner?: AgentRunner;
  codexAdapter?: CodexAdapter;
  readQueuedPromptWork?: ((input: {
    accountId: string;
    deviceId: string | null;
    statuses: import("../../sync-engine/src/index.js").QueueItemSummary["status"][];
    limit: number;
  }) => Promise<import("../../sync-engine/src/index.js").QueueItemSummary[]>) | null;
  writeQueueItem?: ((input: {
    accountId: string;
    queueItem: import("../../sync-engine/src/index.js").QueueItemSummary;
    firestore?: import("firebase/firestore").Firestore | null;
  }) => Promise<import("../../sync-engine/src/index.js").QueueItemSummary>) | null;
  appendQueueItemEvent?: ((input: {
    accountId: string;
    queueItemId: string;
    event: {
      eventType: string;
      message: string;
      severity?: "info" | "success" | "warning" | "error";
      createdAt?: string;
    };
    firestore?: import("firebase/firestore").Firestore | null;
  }) => Promise<import("../../sync-engine/src/index.js").QueueItemEventSummary>) | null;
  now?: () => string;
}): FirestoreAgentQueueExecutor;
