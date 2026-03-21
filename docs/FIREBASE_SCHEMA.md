# FIREBASE_SCHEMA

## Principles
- Every signed-in user reads only their own data.
- `accountId == auth.uid` in v1 so the schema is owner-only now but can evolve into shared accounts later.
- Queue items are first-class records because DeskPilot is a queue-driven system.
- Every queueable record carries `status`, `createdAt`, `updatedAt`, and plain-English error fields when needed.
- Storage paths mirror Firestore ownership so rules stay simple and predictable.

## Firestore Tree
```text
/users/{userId}
  ownerUid
  email
  displayName
  photoUrl
  createdAt
  updatedAt

/accounts/{accountId}
  ownerUid
  label
  plan
  createdAt
  updatedAt

  /settings/app
    ownerUid
    defaultPromptMode
    promptTone
    permissionsNoticeAccepted
    createdAt
    updatedAt

  /devices/{deviceId}
    ownerUid
    deviceId
    platform
    label
    agentVersion
    status
    online
    currentQueueItemId
    currentSessionId
    lastHeartbeatAt
    preferredPromptMode
    createdAt
    updatedAt

    /commands/{commandId}
      ownerUid
      deviceId
      commandType
      status
      payload
      createdAt
      updatedAt
      errorCode
      errorMessage

  /queueItems/{queueItemId}
    ownerUid
    requesterUid
    deviceId
    sessionId
    status
    priority
    summary
    createdAt
    updatedAt
    claimedAt
    closedAt
    claimLeaseUntil
    errorCode
    errorMessage

    /events/{eventId}
      ownerUid
      queueItemId
      eventType
      message
      severity
      createdAt

  /sessions/{sessionId}
    ownerUid
    queueItemId
    deviceId
    status
    mode
    title
    previewMessage
    startedAt
    endedAt
    lastSignalAt
    updatedAt
    errorCode
    errorMessage

    /signals/{signalId}
      ownerUid
      type
      direction
      payload
      createdAt

  /auditEvents/{eventId}
    ownerUid
    deviceId
    queueItemId
    sessionId
    action
    actorType
    summary
    createdAt

  /securityState/{docId}
    ownerUid
    level
    summary
    updatedAt

  /uploads/{uploadId}
    ownerUid
    deviceId
    sessionId
    queueItemId
    uploadKind
    displayName
    path
    status
    contentType
    sizeBytes
    createdAt
    updatedAt
    errorCode
    errorMessage
```

## Storage Tree
```text
/accounts/{accountId}/uploads/{deviceId}/...
/accounts/{accountId}/artifacts/{sessionId}/...
/accounts/{accountId}/logs/...
```

## Ownership Rules
- `/users/{userId}`: owner read and write for profile basics.
- `/accounts/{accountId}` and `/accounts/{accountId}/settings/{settingId}`: owner read and write with immutable ownership fields.
- `/accounts/{accountId}/devices/{deviceId}`: owner read, validated owner create and update for safe device state.
- `/accounts/{accountId}/devices/{deviceId}/commands/{commandId}`: owner read and create, limited owner updates for cancellation and visible status.
- `/accounts/{accountId}/queueItems/{queueItemId}`: owner read, owner create only with `status == "queued"`, and owner update for bounded claim, progress, completion, failure, and cleanup state changes with immutable ownership fields.
- `/accounts/{accountId}/queueItems/{queueItemId}/events/{eventId}`: owner read and append-only create for plain-English progress and terminal summaries.
- `/accounts/{accountId}/sessions/{sessionId}`: owner read only for client SDKs; service side owns lifecycle writes and stale-session cleanup.
- `/accounts/{accountId}/auditEvents/{eventId}` and `/accounts/{accountId}/securityState/{docId}`: owner read only; service side owns writes.
- `/accounts/{accountId}/uploads/{uploadId}`: owner reads safe metadata only. The blob path stays owner-scoped under Storage rules.

## Query and Index Plan
- Devices by `online`, `updatedAt`
- Queue items by `status`, `priority`, `createdAt`
- Queue items by `status`, `updatedAt`
- Queue items by `deviceId`, `status`, `updatedAt`
- Queue items by `requesterUid`, `status`, `updatedAt`
- Sessions by `status`, `updatedAt`
- Sessions by `deviceId`, `startedAt`
- Commands by `status`, `createdAt`
- Audit events by `deviceId`, `createdAt`
- Audit events by `sessionId`, `createdAt`
- Audit events by `queueItemId`, `createdAt`

## No Silent Failures Contract
- Any command, queue item, session, or upload write must store a machine-readable `status`.
- Any failure must store both `errorCode` and a short plain-English `errorMessage`.
- The web and desktop apps should render user-friendly summaries instead of raw Firebase error dumps.
- Security rejections should be anticipated by schema ownership and required indexes, not left to runtime surprises.
- Binary upload transfer is still outside the MVP smoke path. The current contract covers safe metadata persistence and owner-scoped access paths.
