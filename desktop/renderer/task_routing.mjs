export const DEFAULT_AGENT_RUNTIME_ID = "codex";

export function normalizeAgentRuntimeId(
  value,
  fallback = DEFAULT_AGENT_RUNTIME_ID,
) {
  return String(value || fallback).trim() || fallback;
}

export function taskCountsAsRunning(task) {
  return ["queued", "running", "waiting_approval"].includes(
    String(task?.status || ""),
  );
}

export function taskSessionId(task) {
  return String(task?.sessionId || task?.threadId || "").trim();
}

export function taskSessionRuntimeId(task) {
  return normalizeAgentRuntimeId(
    task?.sessionRuntimeId || task?.agentRuntimeId || DEFAULT_AGENT_RUNTIME_ID,
  );
}

export function runtimeSupportsSessionResume(runtimeId, runtimes = []) {
  const normalizedRuntimeId = normalizeAgentRuntimeId(runtimeId);
  return (
    runtimes.some(
      (runtime) =>
        normalizeAgentRuntimeId(runtime?.id) === normalizedRuntimeId &&
        (runtime?.supportsSessionResume === true ||
          runtime?.supportsThreadResume === true),
    ) ||
    normalizedRuntimeId === DEFAULT_AGENT_RUNTIME_ID
  );
}

export function runnableRuntimeIds(runtimes = []) {
  return runtimes
    .filter((runtime) => runtime?.supportsTaskExecution === true)
    .map((runtime) => normalizeAgentRuntimeId(runtime?.id));
}

export function normalizeTaskExecutionRuntime({
  requestedAgentRuntimeId = "",
  preferredAgentRuntimeId = "",
  runtimes = [],
  defaultAgentRuntimeId = DEFAULT_AGENT_RUNTIME_ID,
  forcedRuntimeId = "",
} = {}) {
  const runnableIds = runnableRuntimeIds(runtimes);
  const normalizedForcedRuntimeId = normalizeAgentRuntimeId(
    forcedRuntimeId,
    "",
  );
  if (normalizedForcedRuntimeId && runnableIds.includes(normalizedForcedRuntimeId)) {
    return normalizedForcedRuntimeId;
  }

  const normalizedRequestedRuntimeId = normalizeAgentRuntimeId(
    requestedAgentRuntimeId,
    "",
  );
  if (
    normalizedRequestedRuntimeId &&
    runnableIds.includes(normalizedRequestedRuntimeId)
  ) {
    return normalizedRequestedRuntimeId;
  }

  const normalizedPreferredRuntimeId = normalizeAgentRuntimeId(
    preferredAgentRuntimeId,
    "",
  );
  if (
    normalizedPreferredRuntimeId &&
    runnableIds.includes(normalizedPreferredRuntimeId)
  ) {
    return normalizedPreferredRuntimeId;
  }

  if (runnableIds.includes(defaultAgentRuntimeId)) {
    return defaultAgentRuntimeId;
  }

  return runnableIds[0] || defaultAgentRuntimeId;
}

export function resolveContinuationRuntime({
  requestedAgentRuntimeId = "",
  preferredAgentRuntimeId = "",
  runtimes = [],
  resumeSessionId = "",
  resumeSessionRuntimeId = "",
  replyToTask = null,
  defaultAgentRuntimeId = DEFAULT_AGENT_RUNTIME_ID,
} = {}) {
  const explicitResumeSessionId = String(resumeSessionId || "").trim();
  const replyTaskSessionId = taskSessionId(replyToTask);
  const effectiveResumeSessionId = explicitResumeSessionId || replyTaskSessionId;
  const continuationRuntimeId = normalizeAgentRuntimeId(
    resumeSessionRuntimeId ||
      taskSessionRuntimeId(replyToTask) ||
      requestedAgentRuntimeId ||
      preferredAgentRuntimeId ||
      defaultAgentRuntimeId,
  );

  if (
    effectiveResumeSessionId &&
    runtimeSupportsSessionResume(continuationRuntimeId, runtimes)
  ) {
    return continuationRuntimeId;
  }

  return normalizeTaskExecutionRuntime({
    requestedAgentRuntimeId,
    preferredAgentRuntimeId,
    runtimes,
    defaultAgentRuntimeId,
  });
}

export function taskCanQueueReply(task, runtimes = []) {
  if (!task) {
    return false;
  }

  const runtimeId = taskSessionRuntimeId(task);
  if (!runtimeSupportsSessionResume(runtimeId, runtimes)) {
    return false;
  }

  if (taskSessionId(task)) {
    return true;
  }

  return taskCountsAsRunning(task);
}

export function taskReplyActionLabel(task, runtimes = []) {
  return taskSessionId(task) && taskCanQueueReply(task, runtimes)
    ? "Reply"
    : "Queue reply";
}

export function buildOpenWorkspaceInApplicationCommand({
  ownerUid = "",
  desktopDeviceId = "",
  mobileInstallationId = "",
  applicationId = "",
  appName = "",
  appPath = "",
  workspacePath = "",
} = {}) {
  return {
    ownerUid,
    desktopDeviceId,
    mobileInstallationId,
    type: "open_workspace_in_application",
    applicationId,
    appName,
    appPath,
    workspacePath,
    status: "queued",
    createdAt: "serverTimestamp",
    updatedAt: "serverTimestamp",
  };
}
