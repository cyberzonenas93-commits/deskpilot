import { evaluatePermissions } from "../../permissions-engine/src/index.js";
import { commandTypes, createEnvelope, protocolVersion } from "../../protocol/src/index.js";
import { createPlainEnglishResult } from "../../shared-types/src/index.js";
import {
  appendFirestoreQueueItemEvent,
  claimFirestoreQueueItem,
  createSyncEngine,
  readFirestoreQueuedPromptItems,
  writeFirestoreQueueItem
} from "../../sync-engine/src/index.js";

export function createAgentRunner({
  platform = "mac",
  now = () => new Date().toISOString(),
  onLifecycleEvent = () => {},
  onPermissionEvent = () => {},
  onProtocolEvent = () => {}
} = {}) {
  const tasks = new Map();

  return {
    getTask,
    getSnapshot,
    cancelTask,
    runTask
  };

  function getTask(taskId) {
    return cloneTask(tasks.get(taskId) || null);
  }

  function getSnapshot() {
    return [...tasks.values()].map((task) => cloneTask(task));
  }

  function cancelTask(taskId, reason = "DeskPilot cancelled this task before it finished.") {
    const task = tasks.get(taskId);

    if (!task || isTerminalTaskStatus(task.status)) {
      return getTask(taskId);
    }

    task.cancelRequested = true;
    task.cancelReason = reason;
    task.updatedAt = now();
    onLifecycleEvent({
      type: "task_cancel_requested",
      task: cloneTask(task)
    });

    return getTask(taskId);
  }

  async function runTask({
    taskId,
    accountId,
    deviceId = null,
    commandType = "register_device",
    summary,
    checks = {},
    handler
  }) {
    if (!commandTypes.includes(commandType)) {
      throw new Error(`Unsupported command type: ${commandType}`);
    }

    const existingTask = tasks.get(taskId);

    if (existingTask && !isTerminalTaskStatus(existingTask.status)) {
      throw new Error(`Task ${taskId} is already running.`);
    }

    const permissionCheck = evaluatePermissions({
      platform,
      checks
    });
    onPermissionEvent({
      taskId,
      permissionCheck
    });

    const task = {
      taskId,
      accountId,
      deviceId,
      commandType,
      summary,
      protocolVersion,
      status: "in_progress",
      result: null,
      cancelRequested: false,
      cancelReason: null,
      startedAt: now(),
      endedAt: null,
      updatedAt: now()
    };

    tasks.set(taskId, task);
    onLifecycleEvent({
      type: "task_started",
      task: cloneTask(task)
    });
    onProtocolEvent({
      type: "task_started",
      protocolVersion,
      commandType,
      taskId,
      accountId,
      deviceId
    });

    if (permissionCheck.state === "blocked") {
      return finalizeTask({
        task,
        status: "failed",
        result: createPlainEnglishResult({
          kind: "warning",
          title: "Task needs permission first",
          message: permissionCheck.notice.message,
          nextStep: permissionCheck.notice.nextStep
        }),
        lifecycleType: "task_failed",
        permissionCheck
      });
    }

    try {
      const handlerResult = await handler?.({
        task: cloneTask(task),
        permissionCheck,
        isCancelled: () => tasks.get(taskId)?.cancelRequested === true,
        emitProtocolEvent: (type, payload = {}) =>
          onProtocolEvent({
            type,
            protocolVersion,
            commandType,
            taskId,
            accountId,
            deviceId,
            payload
          })
      });

      if (tasks.get(taskId)?.cancelRequested) {
        return finalizeTask({
          task,
          status: "cancelled",
          result: createPlainEnglishResult({
            kind: "info",
            title: "Task was cancelled",
            message: tasks.get(taskId)?.cancelReason || "DeskPilot cancelled this task before it finished.",
            nextStep: "Start the task again when you are ready."
          }),
          lifecycleType: "task_cancelled",
          permissionCheck
        });
      }

      return finalizeTask({
        task,
        status: "completed",
        result: normalizeTaskResult(handlerResult),
        lifecycleType: "task_completed",
        permissionCheck
      });
    } catch (error) {
      return finalizeTask({
        task,
        status: "failed",
        result: createPlainEnglishResult({
          kind: "warning",
          title: "Task needs another try",
          message: error instanceof Error ? error.message : "DeskPilot could not finish this task.",
          nextStep: "Try the task again or check the host connection."
        }),
        lifecycleType: "task_failed",
        permissionCheck
      });
    }
  }

  function finalizeTask({
    task,
    status,
    result,
    lifecycleType,
    permissionCheck
  }) {
    task.status = status;
    task.result = result;
    task.endedAt = now();
    task.updatedAt = now();

    onLifecycleEvent({
      type: lifecycleType,
      task: cloneTask(task)
    });
    onProtocolEvent({
      type: lifecycleType,
      protocolVersion,
      commandType: task.commandType,
      taskId: task.taskId,
      accountId: task.accountId,
      deviceId: task.deviceId
    });

    return {
      task: cloneTask(task),
      result,
      permissionCheck
    };
  }
}

export function createCodexAdapter({
  now = () => new Date().toISOString()
} = {}) {
  return {
    taskToCommandEnvelope,
    resultToResponseEnvelope,
    failureToResponseEnvelope
  };

  function taskToCommandEnvelope({
    task,
    messageId = `${task.taskId}-request`,
    createdAt = now()
  }) {
    validateTask(task);

    return createEnvelope({
      kind: "command",
      accountId: task.accountId,
      deviceId: task.deviceId,
      sessionId: null,
      messageId,
      createdAt,
      payload: {
        commandType: task.commandType,
        summary: task.summary,
        args: {
          taskId: task.taskId
        }
      }
    });
  }

  function resultToResponseEnvelope({
    task,
    result,
    sessionId = null,
    messageId = `${task.taskId}-response`,
    createdAt = now()
  }) {
    validateTask(task);

    return createEnvelope({
      kind: "prompt_response",
      accountId: task.accountId,
      deviceId: task.deviceId,
      sessionId,
      messageId,
      createdAt,
      payload: {
        responseText: result.message,
        result: normalizeTaskResult(result)
      }
    });
  }

  function failureToResponseEnvelope({
    task,
    error,
    sessionId = null,
    messageId = `${task.taskId}-failure`,
    createdAt = now()
  }) {
    return resultToResponseEnvelope({
      task,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "Agent task needs another try",
        message: error instanceof Error ? error.message : "DeskPilot could not finish this agent task.",
        nextStep: "Retry the task or check the host connection."
      }),
      sessionId,
      messageId,
      createdAt
    });
  }
}

export function createFirestoreAgentQueueExecutor({
  accountId,
  deviceId = null,
  firestore = null,
  syncEngine = createSyncEngine({ accountId }),
  agentRunner = createAgentRunner({ platform: "mac" }),
  codexAdapter = createCodexAdapter(),
  readQueuedPromptWork = null,
  claimQueueItemLease = null,
  writeQueueItem = null,
  appendQueueItemEvent = null,
  now = () => new Date().toISOString()
} = {}) {
  if (!accountId) {
    throw new Error("DeskPilot needs an account id before it can execute queued work.");
  }

  return {
    getSnapshot,
    readNextQueuedPromptWork,
    claimNextQueuedPromptWork,
    runNextQueuedPromptWork
  };

  function getSnapshot() {
    return syncEngine.getSnapshot();
  }

  async function readNextQueuedPromptWork({
    limit = 1,
    statuses = ["queued"]
  } = {}) {
    if (readQueuedPromptWork) {
      return readQueuedPromptWork({
        accountId,
        deviceId,
        statuses,
        limit
      });
    }

    return readFirestoreQueuedPromptItems({
      accountId,
      firestore,
      statuses,
      deviceId,
      limit
    });
  }

  async function claimNextQueuedPromptWork({
    limit = 1
  } = {}) {
    const queueItems = await readNextQueuedPromptWork({
      limit: Math.max(limit, 10),
      statuses: ["queued", "claimed", "in_progress"]
    });

    for (const queueItem of queueItems) {
      const claimedQueueItem = await claimQueueItem(queueItem);

      if (claimedQueueItem) {
        return claimedQueueItem;
      }
    }

    return null;
  }

  async function runNextQueuedPromptWork({
    handler = null
  } = {}) {
    const claimedQueueItem = await claimNextQueuedPromptWork();

    if (!claimedQueueItem) {
      return {
        ok: true,
        status: "idle",
        queueItem: null,
        task: null,
        result: createPlainEnglishResult({
          kind: "info",
          title: "No queued work was ready",
          message: "DeskPilot did not find any prompt work to claim for this account.",
          nextStep: "Submit a prompt when you are ready to continue.",
          details: []
        }),
        responseEnvelope: null
      };
    }

    const taskResult = await agentRunner.runTask({
      taskId: claimedQueueItem.queueItemId,
      accountId,
      deviceId: claimedQueueItem.deviceId,
      commandType: "run_prompt",
      summary: claimedQueueItem.summary,
      handler: async (taskContext) => {
        await reportProgress({
          queueItem: claimedQueueItem,
          message: "DeskPilot claimed this prompt and is getting started.",
          severity: "info"
        });

        const result = await handler?.({
          ...taskContext,
          queueItem: claimedQueueItem,
          reportProgress: (input) => reportProgress({
            queueItem: claimedQueueItem,
            ...normalizeQueueProgressInput(input)
          }),
          appendQueueEvent: (input) => appendQueueEvent({
            queueItem: claimedQueueItem,
            ...normalizeQueueEventInput(input)
          }),
          codexAdapter,
          now
        });

        if (typeof result === "undefined") {
          return defaultAgentTaskResult(claimedQueueItem);
        }

        return result;
      }
    });

    const completedQueueItem = await finalizeQueueItemFromTask({
      queueItem: claimedQueueItem,
      task: taskResult.task,
      result: taskResult.result
    });

    const responseEnvelope = taskResult.task.status === "failed"
      ? codexAdapter.failureToResponseEnvelope({
        task: taskResult.task,
        error: taskResult.result.message
      })
      : codexAdapter.resultToResponseEnvelope({
        task: taskResult.task,
        result: taskResult.result
      });

    return {
      ok: taskResult.task.status === "completed",
      status: taskResult.task.status,
      queueItem: completedQueueItem,
      task: taskResult.task,
      result: taskResult.result,
      permissionCheck: taskResult.permissionCheck,
      responseEnvelope
    };
  }

  async function claimQueueItem(queueItem) {
    const claimedQueueItem = claimQueueItemLease
      ? await claimQueueItemLease({
        accountId,
        queueItem,
        firestore,
        leaseMinutes: 10,
        now
      })
      : await claimFirestoreQueueItem({
        accountId,
        queueItemId: queueItem.queueItemId,
        firestore,
        leaseMinutes: 10,
        now
      });

    if (!claimedQueueItem) {
      return null;
    }

    await appendEvent(claimedQueueItem, {
      eventType: "claimed",
      message: "DeskPilot claimed this prompt and is starting work.",
      severity: "info"
    });

    return claimedQueueItem;
  }

  async function reportProgress({
    queueItem,
    message,
    severity = "info"
  }) {
    const updatedAt = now();
    const inProgressQueueItem = {
      ...queueItem,
      status: "in_progress",
      summary: message,
      claimLeaseUntil: addMinutes(updatedAt, 10),
      updatedAt
    };

    await persistQueueItem(inProgressQueueItem);
    await appendEvent(inProgressQueueItem, {
      eventType: "progress",
      message,
      severity,
      createdAt: updatedAt
    });

    return inProgressQueueItem;
  }

  async function finalizeQueueItemFromTask({
    queueItem,
    task,
    result
  }) {
    const finishedAt = now();
    const status = task.status === "completed"
      ? "completed"
      : task.status === "cancelled"
        ? "cancelled"
        : "failed";
    const nextQueueItem = {
      ...queueItem,
      status,
      summary: result.message,
      errorCode: status === "failed" ? "agent_task_failed" : null,
      errorMessage: status === "failed" ? result.message : null,
      claimLeaseUntil: null,
      closedAt: finishedAt,
      updatedAt: finishedAt
    };

    await persistQueueItem(nextQueueItem);
    await appendEvent(nextQueueItem, {
      eventType: status,
      message: result.message,
      severity: status === "completed" ? "success" : "warning",
      createdAt: finishedAt
    });

    return nextQueueItem;
  }

  async function persistQueueItem(queueItem) {
    const persistedQueueItem = writeQueueItem
      ? await writeQueueItem({
        accountId,
        queueItem,
        firestore
      })
      : await writeFirestoreQueueItem({
        accountId,
        queueItem,
        firestore
      });

    syncEngine.upsertLocalQueueItem(persistedQueueItem);
    return persistedQueueItem;
  }

  async function appendEvent(queueItem, event) {
    return appendQueueItemEvent
      ? appendQueueItemEvent({
        accountId,
        queueItemId: queueItem.queueItemId,
        event,
        firestore
      })
      : appendFirestoreQueueItemEvent({
        accountId,
        queueItemId: queueItem.queueItemId,
        event,
        firestore
      });
  }
}

function defaultAgentTaskResult(queueItem) {
  return createPlainEnglishResult({
    kind: "success",
    title: "Prompt work is complete",
    message: `DeskPilot finished the queued prompt: ${queueItem.summary}`,
    nextStep: "Review the result summary in the account feed.",
    details: []
  });
}

function normalizeQueueProgressInput(input) {
  if (typeof input === "string") {
    return {
      message: input,
      severity: "info"
    };
  }

  return {
    message: input?.message || "DeskPilot is making progress on this prompt.",
    severity: input?.severity || "info"
  };
}

function normalizeQueueEventInput(input) {
  return {
    eventType: input?.eventType || "progress",
    message: input?.message || "DeskPilot updated the prompt status.",
    severity: input?.severity || "info",
    createdAt: input?.createdAt
  };
}

function addMinutes(timestamp, minutes) {
  const date = new Date(timestamp);
  date.setMinutes(date.getMinutes() + minutes);
  return date.toISOString();
}

function normalizeTaskResult(result) {
  if (
    result
    && typeof result === "object"
    && typeof result.title === "string"
    && typeof result.message === "string"
  ) {
    return createPlainEnglishResult({
      kind: result.kind || "success",
      title: result.title,
      message: result.message,
      nextStep: result.nextStep || "Move on to the next bounded task when you are ready."
    });
  }

  if (typeof result === "string") {
    return createPlainEnglishResult({
      kind: "success",
      title: "Task is complete",
      message: result,
      nextStep: "Move on to the next bounded task when you are ready."
    });
  }

  return createPlainEnglishResult({
    kind: "success",
    title: "Task is complete",
    message: "DeskPilot finished the task successfully.",
    nextStep: "Move on to the next bounded task when you are ready."
  });
}

function isTerminalTaskStatus(status) {
  return status === "completed" || status === "cancelled" || status === "failed";
}

function validateTask(task) {
  if (!task?.taskId || !task?.accountId || !task?.commandType || !task?.summary) {
    throw new Error("Adapter requires a task with taskId, accountId, commandType, and summary.");
  }
}

function cloneTask(task) {
  return task ? structuredClone(task) : null;
}
