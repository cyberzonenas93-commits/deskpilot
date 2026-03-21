export const devicePlatforms = Object.freeze(["web", "mac", "windows"]);
export const deviceStatuses = Object.freeze([
  "online",
  "offline",
  "connecting",
  "needs_attention"
]);
export const promptModes = Object.freeze(["guided", "quick_reply", "handoff"]);
export const queueItemStatuses = Object.freeze([
  "queued",
  "claimed",
  "in_progress",
  "waiting_on_owner",
  "completed",
  "failed",
  "cancelled"
]);
export const sessionStatuses = Object.freeze([
  "pending",
  "ready",
  "active",
  "reconnecting",
  "completed",
  "failed",
  "cancelled"
]);
export const sessionModes = Object.freeze(["prompt", "remote_control", "hybrid"]);
export const uploadStatuses = Object.freeze([
  "pending",
  "uploading",
  "available",
  "failed",
  "cancelled"
]);
export const resultKinds = Object.freeze(["success", "info", "warning", "error"]);

const terminalQueueStatuses = new Set(["completed", "failed", "cancelled"]);
const terminalSessionStatuses = new Set(["completed", "failed", "cancelled"]);
const terminalUploadStatuses = new Set(["available", "failed", "cancelled"]);

export function createPlainEnglishResult({
  kind = "info",
  title,
  message,
  nextStep = null,
  details = []
}) {
  return {
    kind,
    title,
    message,
    nextStep,
    details
  };
}

export function isTerminalQueueItemStatus(status) {
  return terminalQueueStatuses.has(status);
}

export function isTerminalSessionStatus(status) {
  return terminalSessionStatuses.has(status);
}

export function isTerminalUploadStatus(status) {
  return terminalUploadStatuses.has(status);
}
