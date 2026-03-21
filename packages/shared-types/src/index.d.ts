export type ISODateString = string;
export type DevicePlatform = "web" | "mac" | "windows";
export type DeviceStatus = "online" | "offline" | "connecting" | "needs_attention";
export type PromptMode = "guided" | "quick_reply" | "handoff";
export type QueueItemStatus =
  | "queued"
  | "claimed"
  | "in_progress"
  | "waiting_on_owner"
  | "completed"
  | "failed"
  | "cancelled";
export type SessionStatus =
  | "pending"
  | "ready"
  | "active"
  | "reconnecting"
  | "completed"
  | "failed"
  | "cancelled";
export type SessionMode = "prompt" | "remote_control" | "hybrid";
export type UploadStatus = "pending" | "uploading" | "available" | "failed" | "cancelled";
export type ResultKind = "success" | "info" | "warning" | "error";

export interface PlainEnglishResult {
  kind: ResultKind;
  title: string;
  message: string;
  nextStep: string | null;
  details: string[];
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
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface DeviceSummary {
  deviceId: string;
  ownerUid: string;
  platform: DevicePlatform;
  label: string;
  agentVersion: string;
  status: DeviceStatus;
  preferredPromptMode: PromptMode | null;
  currentQueueItemId: string | null;
  currentSessionId: string | null;
  online: boolean;
  lastHeartbeatAt: ISODateString | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export interface QueueItemSummary {
  queueItemId: string;
  ownerUid: string;
  requesterUid: string;
  deviceId: string;
  sessionId: string | null;
  status: QueueItemStatus;
  priority: number;
  summary: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  claimedAt: ISODateString | null;
  closedAt: ISODateString | null;
  claimLeaseUntil: ISODateString | null;
}

export interface SessionSummary {
  sessionId: string;
  ownerUid: string;
  queueItemId: string | null;
  deviceId: string;
  status: SessionStatus;
  mode: SessionMode;
  title: string;
  previewMessage: string;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: ISODateString | null;
  endedAt: ISODateString | null;
  lastSignalAt: ISODateString | null;
  updatedAt: ISODateString;
}

export interface UploadState {
  uploadId: string;
  ownerUid: string;
  deviceId: string;
  path: string;
  contentType: string;
  sizeBytes: number;
  status: UploadStatus;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export declare const devicePlatforms: readonly DevicePlatform[];
export declare const deviceStatuses: readonly DeviceStatus[];
export declare const promptModes: readonly PromptMode[];
export declare const queueItemStatuses: readonly QueueItemStatus[];
export declare const sessionStatuses: readonly SessionStatus[];
export declare const sessionModes: readonly SessionMode[];
export declare const uploadStatuses: readonly UploadStatus[];
export declare const resultKinds: readonly ResultKind[];

export declare function createPlainEnglishResult(input: {
  kind?: ResultKind;
  title: string;
  message: string;
  nextStep?: string | null;
  details?: string[];
}): PlainEnglishResult;

export declare function isTerminalQueueItemStatus(status: QueueItemStatus): boolean;
export declare function isTerminalSessionStatus(status: SessionStatus): boolean;
export declare function isTerminalUploadStatus(status: UploadStatus): boolean;
