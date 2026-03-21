import http from "node:http";
import { WebSocketServer } from "ws";

import {
  adaptTransportProfile,
  createTransportMessage,
  normalizeTransportProtocol,
  parseTransportMessage,
  protocolVersion,
  resolveTransportProfile,
  sessionSignalTypes,
  transportAdaptiveTiers,
  transportQualityModes,
  transportRoles
} from "../../../packages/protocol/src/index.js";
import { isTerminalSessionStatus } from "../../../packages/shared-types/src/index.js";
import { createSyncEngine } from "../../../packages/sync-engine/src/index.js";
import {
  createAdminFirestore,
  createFirebaseAdminApp,
  readFirebaseAdminRuntimeEnv
} from "./firebase.js";
export {
  createAdminFirestore,
  createFirebaseAdminApp,
  readFirebaseAdminRuntimeEnv
};

export function createSignalingService({
  createAccountSyncEngine = ({ accountId }) => createSyncEngine({ accountId }),
  firestore = null,
  loadPersistedSession = null,
  listPersistedSessions = null,
  persistSession = null,
  now = () => new Date().toISOString()
} = {}) {
  const accountStores = new Map();
  const sessionRegistry = new Map();
  const transportSessions = new Map();
  let transportPeerSequence = 0;
  const sessionPersistence = createSessionPersistence({
    firestore,
    loadPersistedSession,
    listPersistedSessions,
    persistSession
  });

  return {
    health,
    joinSession,
    joinPersistedSession,
    readPersistedSession,
    updatePersistedSessionState,
    announceStream,
    announcePersistedStream,
    stopStream,
    stopPersistedStream,
    disconnectStream,
    disconnectPersistedStream,
    sweepStaleSessions,
    createServer,
    start,
    getAccountSnapshot,
    getSessionCount,
    getTransportSnapshot
  };

  function health() {
    return {
      ok: true,
      service: "deskpilot-signaling",
      protocolVersion,
      time: now(),
      accountCount: accountStores.size,
      sessionCount: sessionRegistry.size
    };
  }

  function joinSession({ authenticatedAccountId, accountId, deviceId, sessionId, mode = "prompt" }) {
    if (!authenticatedAccountId) {
      return rejection(401, "Sign-in is required before DeskPilot can join a session.");
    }

    if (authenticatedAccountId !== accountId) {
      return rejection(403, "This session belongs to a different account.");
    }

    if (!accountId || !deviceId || !sessionId) {
      return rejection(400, "DeskPilot needs an account, device, and session before it can connect.");
    }

    const store = getOrCreateAccountStore(accountId);
    const sessionRecord = {
      sessionId,
      ownerUid: accountId,
      queueItemId: null,
      deviceId,
      status: "ready",
      mode,
      title: "Live session",
      previewMessage: "DeskPilot is preparing the live session connection.",
      errorCode: null,
      errorMessage: null,
      startedAt: null,
      endedAt: null,
      lastSignalAt: now(),
      updatedAt: now()
    };

    store.upsertLocalSession(sessionRecord);
    store.noteRetry("DeskPilot is preparing the live session connection.");

    const sessionKey = `${accountId}:${sessionId}`;
    sessionRegistry.set(sessionKey, {
      accountId,
      deviceId,
      sessionId,
      mode,
      joinedAt: now()
    });

    return {
      ok: true,
      statusCode: 200,
      result: {
        title: "Session join is ready",
        message: "DeskPilot accepted the session join for this account.",
        nextStep: "Open the live session screen to continue."
      },
      session: sessionRegistry.get(sessionKey),
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  async function joinPersistedSession({
    authenticatedAccountId,
    accountId,
    deviceId,
    sessionId,
    mode = "prompt"
  }) {
    const rejectionResult = validateSessionJoin({
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId
    });

    if (rejectionResult) {
      return rejectionResult;
    }

    const store = getOrCreateAccountStore(accountId);
    const existingSession = await loadCurrentSession({
      accountId,
      sessionId,
      store,
      sessionPersistence
    });
    const sessionRecord = {
      ...existingSession,
      sessionId,
      ownerUid: accountId,
      queueItemId: existingSession?.queueItemId || null,
      deviceId,
      status: "ready",
      mode,
      title: existingSession?.title || "Live session",
      previewMessage: "DeskPilot is preparing the live session connection.",
      errorCode: null,
      errorMessage: null,
      startedAt: existingSession?.startedAt || null,
      endedAt: null,
      lastSignalAt: now(),
      updatedAt: now()
    };

    try {
      await sessionPersistence.persistSession({
        accountId,
        sessionId,
        session: sessionRecord
      });
    } catch (error) {
      return createPersistenceFailure({
        accountId,
        store,
        error
      });
    }

    store.upsertLocalSession(sessionRecord);
    store.noteRetry("DeskPilot is preparing the live session connection.");

    const sessionKey = `${accountId}:${sessionId}`;
    sessionRegistry.set(sessionKey, {
      accountId,
      deviceId,
      sessionId,
      mode,
      joinedAt: now()
    });

    return {
      ok: true,
      statusCode: 200,
      result: {
        title: "Session join is ready",
        message: "DeskPilot accepted the session join for this account.",
        nextStep: "Open the live session screen to continue."
      },
      session: sessionRegistry.get(sessionKey),
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  async function readPersistedSession({
    accountId,
    sessionId
  }) {
    const store = getOrCreateAccountStore(accountId);
    return loadCurrentSession({
      accountId,
      sessionId,
      store,
      sessionPersistence
    });
  }

  async function updatePersistedSessionState({
    accountId,
    sessionId,
    patch = {}
  }) {
    if (!accountId || !sessionId) {
      return missingStream();
    }

    const store = getOrCreateAccountStore(accountId);
    const currentSession = await loadCurrentSession({
      accountId,
      sessionId,
      store,
      sessionPersistence
    });

    if (!currentSession) {
      return missingStream();
    }

    const runtimePatch = hasRuntimeSessionPatch(patch);
    const resolvedStatus =
      patch.status
      || (shouldForceReconnectStatus({
        currentStatus: currentSession.status,
        patch
      })
        ? "reconnecting"
        : currentSession.status);
    const sessionRecord = {
      ...currentSession,
      ...patch,
      sessionId,
      ownerUid: currentSession.ownerUid || accountId,
      status: resolvedStatus,
      lastSignalAt:
        patch.lastSignalAt
        || (runtimePatch && !isTerminalSessionStatus(resolvedStatus) ? now() : currentSession.lastSignalAt || null),
      updatedAt: patch.updatedAt || now()
    };

    try {
      await sessionPersistence.persistSession({
        accountId,
        sessionId,
        session: sessionRecord
      });
    } catch (error) {
      return createPersistenceFailure({
        accountId,
        store,
        error
      });
    }

    store.upsertLocalSession(sessionRecord);

    return {
      ok: true,
      statusCode: 200,
      session: sessionRecord,
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  function announceStream({ authenticatedAccountId, accountId, deviceId, sessionId }) {
    const joinResult = joinSession({
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId,
      mode: "remote_control"
    });

    if (!joinResult.ok) {
      return joinResult;
    }

    const store = getOrCreateAccountStore(accountId);
    const currentSession = findSession(store, sessionId);
    const sessionRecord = {
      ...currentSession,
      sessionId,
      ownerUid: accountId,
      deviceId,
      status: "active",
      mode: "remote_control",
      title: "Host screen stream",
      previewMessage: "DeskPilot announced this host as ready to share its screen.",
      errorCode: null,
      errorMessage: null,
      startedAt: currentSession?.startedAt || now(),
      endedAt: null,
      lastSignalAt: now(),
      updatedAt: now()
    };

    store.upsertLocalSession(sessionRecord);

    return {
      ok: true,
      statusCode: 200,
      result: {
        title: "Screen stream is ready",
        message: "DeskPilot announced this host as ready to share its screen.",
        nextStep: "Keep the host open while a viewer joins or stop the stream when you are done."
      },
      session: sessionRegistry.get(`${accountId}:${sessionId}`),
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  async function announcePersistedStream({ authenticatedAccountId, accountId, deviceId, sessionId }) {
    const joinResult = await joinPersistedSession({
      authenticatedAccountId,
      accountId,
      deviceId,
      sessionId,
      mode: "remote_control"
    });

    if (!joinResult.ok) {
      return joinResult;
    }

    const store = getOrCreateAccountStore(accountId);
    const currentSession = await loadCurrentSession({
      accountId,
      sessionId,
      store,
      sessionPersistence
    });
    const sessionRecord = {
      ...currentSession,
      sessionId,
      ownerUid: accountId,
      deviceId,
      status: "active",
      mode: "remote_control",
      title: "Host screen stream",
      previewMessage: "DeskPilot announced this host as ready to share its screen.",
      errorCode: null,
      errorMessage: null,
      startedAt: currentSession?.startedAt || now(),
      endedAt: null,
      lastSignalAt: now(),
      updatedAt: now()
    };

    try {
      await sessionPersistence.persistSession({
        accountId,
        sessionId,
        session: sessionRecord
      });
    } catch (error) {
      return createPersistenceFailure({
        accountId,
        store,
        error
      });
    }

    store.upsertLocalSession(sessionRecord);

    return {
      ok: true,
      statusCode: 200,
      result: {
        title: "Screen stream is ready",
        message: "DeskPilot announced this host as ready to share its screen.",
        nextStep: "Keep the host open while a viewer joins or stop the stream when you are done."
      },
      session: sessionRegistry.get(`${accountId}:${sessionId}`),
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  function stopStream({ authenticatedAccountId, accountId, sessionId }) {
    if (!authenticatedAccountId) {
      return rejection(401, "Sign-in is required before DeskPilot can stop a stream.");
    }

    if (authenticatedAccountId !== accountId) {
      return rejection(403, "This stream belongs to a different account.");
    }

    const sessionKey = `${accountId}:${sessionId}`;
    const registrySession = sessionRegistry.get(sessionKey);

    if (!registrySession) {
      return missingStream();
    }

    const store = getOrCreateAccountStore(accountId);
    const currentSession = findSession(store, sessionId);
    store.upsertLocalSession({
      ...currentSession,
      sessionId,
      ownerUid: accountId,
      deviceId: registrySession.deviceId,
      status: "completed",
      mode: "remote_control",
      title: "Host screen stream",
      previewMessage: "DeskPilot stopped sharing this Mac screen.",
      errorCode: null,
      errorMessage: null,
      startedAt: currentSession?.startedAt || registrySession.joinedAt,
      endedAt: now(),
      lastSignalAt: now(),
      updatedAt: now()
    });

    sessionRegistry.delete(sessionKey);

    return {
      ok: true,
      statusCode: 200,
      result: {
        title: "Screen stream stopped",
        message: "DeskPilot told the signaling service that this Mac stopped sharing its screen.",
        nextStep: "You can start a new stream whenever you are ready."
      },
      session: registrySession,
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  async function stopPersistedStream({ authenticatedAccountId, accountId, sessionId }) {
    if (!authenticatedAccountId) {
      return rejection(401, "Sign-in is required before DeskPilot can stop a stream.");
    }

    if (authenticatedAccountId !== accountId) {
      return rejection(403, "This stream belongs to a different account.");
    }

    const sessionKey = `${accountId}:${sessionId}`;
    const registrySession = sessionRegistry.get(sessionKey);
    const store = getOrCreateAccountStore(accountId);
    const currentSession = await loadCurrentSession({
      accountId,
      sessionId,
      store,
      sessionPersistence
    });

    if (!registrySession && !currentSession) {
      return missingStream();
    }

    const sessionRecord = {
      ...currentSession,
      sessionId,
      ownerUid: accountId,
      deviceId: registrySession?.deviceId || currentSession?.deviceId,
      status: "completed",
      mode: "remote_control",
      title: currentSession?.title || "Host screen stream",
      previewMessage: "DeskPilot stopped sharing this screen.",
      errorCode: null,
      errorMessage: null,
      startedAt: currentSession?.startedAt || registrySession?.joinedAt || now(),
      endedAt: now(),
      lastSignalAt: now(),
      updatedAt: now()
    };

    try {
      await sessionPersistence.persistSession({
        accountId,
        sessionId,
        session: sessionRecord
      });
    } catch (error) {
      return createPersistenceFailure({
        accountId,
        store,
        error
      });
    }

    store.upsertLocalSession(sessionRecord);
    sessionRegistry.delete(sessionKey);

    return {
      ok: true,
      statusCode: 200,
      result: {
        title: "Screen stream stopped",
        message: "DeskPilot saved that this host stopped sharing its screen.",
        nextStep: "You can start a new stream whenever you are ready."
      },
      session: registrySession || {
        accountId,
        deviceId: sessionRecord.deviceId,
        sessionId,
        mode: sessionRecord.mode,
        joinedAt: sessionRecord.startedAt || now()
      },
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  function disconnectStream({ accountId, sessionId }) {
    const sessionKey = `${accountId}:${sessionId}`;
    const registrySession = sessionRegistry.get(sessionKey);

    if (!registrySession) {
      return missingStream();
    }

    const store = getOrCreateAccountStore(accountId);
    const currentSession = findSession(store, sessionId);
    store.upsertLocalSession({
      ...currentSession,
      sessionId,
      ownerUid: accountId,
      deviceId: registrySession.deviceId,
      status: "reconnecting",
      mode: "remote_control",
      title: "Host screen stream",
      previewMessage: "DeskPilot lost the signaling connection for this Mac stream.",
      errorCode: "signal_connection_lost",
      errorMessage: "DeskPilot will keep retrying until the signaling path returns.",
      startedAt: currentSession?.startedAt || registrySession.joinedAt,
      endedAt: null,
      lastSignalAt: now(),
      updatedAt: now()
    });

    return {
      ok: false,
      statusCode: 503,
      result: {
        title: "Stream connection was lost",
        message: "DeskPilot lost the signaling path for this Mac stream.",
        nextStep: "Keep the host open while DeskPilot reconnects."
      },
      session: registrySession,
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  async function disconnectPersistedStream({ accountId, sessionId }) {
    const sessionKey = `${accountId}:${sessionId}`;
    const registrySession = sessionRegistry.get(sessionKey);
    const store = getOrCreateAccountStore(accountId);
    const currentSession = await loadCurrentSession({
      accountId,
      sessionId,
      store,
      sessionPersistence
    });

    if (!registrySession && !currentSession) {
      return missingStream();
    }

    const sessionRecord = {
      ...currentSession,
      sessionId,
      ownerUid: accountId,
      deviceId: registrySession?.deviceId || currentSession?.deviceId,
      status: "reconnecting",
      mode: "remote_control",
      title: currentSession?.title || "Host screen stream",
      previewMessage: "DeskPilot lost the signaling connection for this stream.",
      errorCode: "signal_connection_lost",
      errorMessage: "DeskPilot will keep retrying until the signaling path returns.",
      startedAt: currentSession?.startedAt || registrySession?.joinedAt || now(),
      endedAt: null,
      lastSignalAt: now(),
      updatedAt: now()
    };

    try {
      await sessionPersistence.persistSession({
        accountId,
        sessionId,
        session: sessionRecord
      });
    } catch (error) {
      return createPersistenceFailure({
        accountId,
        store,
        error
      });
    }

    store.upsertLocalSession(sessionRecord);

    return {
      ok: false,
      statusCode: 503,
      result: {
        title: "Stream connection was lost",
        message: "DeskPilot lost the signaling path for this stream.",
        nextStep: "Keep the host open while DeskPilot reconnects."
      },
      session: registrySession || {
        accountId,
        deviceId: sessionRecord.deviceId,
        sessionId,
        mode: sessionRecord.mode,
        joinedAt: sessionRecord.startedAt || now()
      },
      syncStatus: store.getSnapshot().syncStatus
    };
  }

  function getAccountSnapshot(accountId) {
    return getOrCreateAccountStore(accountId).getSnapshot();
  }

  function getSessionCount() {
    return sessionRegistry.size;
  }

  function getTransportSnapshot({
    accountId,
    sessionId
  }) {
    const session = transportSessions.get(createTransportSessionKey({
      accountId,
      sessionId
    }));

    if (!session) {
      return null;
    }

    return buildTransportSnapshot(session);
  }

  async function sweepStaleSessions({
    accountId = null,
    staleAfterMs = 2 * 60 * 1000
  } = {}) {
    const accountsToSweep = accountId
      ? [accountId]
      : [...accountStores.keys()];
    const sweptSessions = [];
    const failedSessions = [];

    for (const currentAccountId of accountsToSweep) {
      const store = getOrCreateAccountStore(currentAccountId);
      const asOf = now();
      let persistedSessions = [];

      try {
        persistedSessions = await sessionPersistence.listSessions({
          accountId: currentAccountId
        });
      } catch (error) {
        store.noteFailure(error);
        failedSessions.push({
          accountId: currentAccountId,
          sessionId: null,
          error
        });
        continue;
      }

      const snapshot = store.getSnapshot();
      const staleSessions = mergeSessionsForSweep(snapshot.sessions, persistedSessions)
        .filter((session) => isStaleLiveSession(session, staleAfterMs, asOf));

      for (const session of staleSessions) {
        const sessionRecord = buildStaleSessionRecord({
          accountId: currentAccountId,
          session,
          asOf
        });

        try {
          await sessionPersistence.persistSession({
            accountId: currentAccountId,
            sessionId: session.sessionId,
            session: sessionRecord
          });
          store.upsertLocalSession(sessionRecord);
          sessionRegistry.delete(`${currentAccountId}:${session.sessionId}`);
          sweptSessions.push(sessionRecord);
        } catch (error) {
          store.noteFailure(error);
          failedSessions.push({
            accountId: currentAccountId,
            sessionId: session.sessionId,
            error
          });
        }
      }
    }

    return {
      sweptCount: sweptSessions.length,
      failedCount: failedSessions.length,
      sessions: sweptSessions
    };
  }

  function createServer() {
    const server = http.createServer(async (request, response) => {
      applyBrowserCors(response);

      if (request.method === "OPTIONS") {
        return sendEmpty(response, 204);
      }

      if (request.method === "GET" && request.url === "/health") {
        return sendJson(response, 200, health());
      }

      if (request.method === "POST" && request.url === "/sessions/join") {
        const body = await readJsonBody(request);
        const authenticatedAccountId = extractAuthenticatedAccountId(request);
        const joinResult = await joinPersistedSession({
          authenticatedAccountId,
          accountId: body.accountId,
          deviceId: body.deviceId,
          sessionId: body.sessionId,
          mode: body.mode
        });

        return sendJson(response, joinResult.statusCode, joinResult);
      }

      return sendJson(response, 404, {
        ok: false,
        statusCode: 404,
        result: {
          title: "Route not found",
          message: "DeskPilot could not find that signaling route.",
          nextStep: "Check the request path and try again."
        }
      });
    });

    attachRealtimeTransportServer(server);
    return server;
  }

  async function start({ port = 0, host = "127.0.0.1" } = {}) {
    const server = createServer();

    await new Promise((resolve) => server.listen(port, host, resolve));

    const address = server.address();

    return {
      server,
      host,
      port: typeof address === "object" && address ? address.port : port,
      close: () => new Promise((resolve, reject) => {
        server.__deskpilotCloseTransport?.();
        server.close((error) => (error ? reject(error) : resolve()));
      })
    };
  }

  function getOrCreateAccountStore(accountId) {
    if (!accountStores.has(accountId)) {
      accountStores.set(accountId, createAccountSyncEngine({ accountId }));
    }

    return accountStores.get(accountId);
  }

  function attachRealtimeTransportServer(server) {
    if (server.__deskpilotTransportAttached === true) {
      return;
    }

    const websocketServer = new WebSocketServer({
      noServer: true
    });

    server.__deskpilotTransportAttached = true;
    server.__deskpilotCloseTransport = () => {
      for (const client of websocketServer.clients) {
        try {
          client.terminate();
        } catch (error) {
          // Ignore socket shutdown noise during bounded transport cleanup.
        }
      }

      websocketServer.close();
    };
    server.on("upgrade", async (request, socket, head) => {
      const requestUrl = new URL(
        request.url || "/",
        `http://${request.headers.host || "127.0.0.1"}`
      );

      if (requestUrl.pathname !== "/transport") {
        socket.destroy();
        return;
      }

      try {
        const connectionInfo = await validateTransportUpgrade({
          request,
          requestUrl
        });
        websocketServer.handleUpgrade(request, socket, head, (websocket) => {
          websocketServer.emit("connection", websocket, request, connectionInfo);
        });
      } catch (error) {
        socket.write([
          "HTTP/1.1 401 Unauthorized",
          "Connection: close",
          "Content-Type: text/plain; charset=utf-8",
          "",
          "DeskPilot rejected this realtime transport connection."
        ].join("\r\n"));
        socket.destroy();
      }
    });

    websocketServer.on("connection", (websocket, request, connectionInfo) => {
      const transportSession = getOrCreateTransportSession(connectionInfo);
      registerTransportPeer({
        websocket,
        request,
        transportSession,
        connectionInfo
      });
    });

    server.on("close", () => {
      server.__deskpilotCloseTransport?.();
    });
  }

  async function validateTransportUpgrade({
    request,
    requestUrl
  }) {
    const authenticatedAccountId =
      extractAuthenticatedAccountId(request)
      || readStringQuery(requestUrl, "authAccountId");
    const accountId = readStringQuery(requestUrl, "accountId");
    const sessionId = readStringQuery(requestUrl, "sessionId");
    const deviceId = readStringQuery(requestUrl, "deviceId");
    const role = readStringQuery(requestUrl, "role");
    const qualityMode = normalizeTransportQualityMode(
      readStringQuery(requestUrl, "qualityMode")
    );
    const requestedTransport = normalizeTransportProtocol(
      readStringQuery(requestUrl, "requestedTransport")
    );

    if (!transportRoles.includes(role)) {
      throw new Error("DeskPilot needs a supported transport role before it can open a realtime session.");
    }

    const rejectionResult = validateSessionJoin({
      authenticatedAccountId,
      accountId,
      deviceId: role === "host" ? deviceId : deviceId || "viewer",
      sessionId
    });

    if (rejectionResult) {
      throw new Error(rejectionResult.result.message);
    }

    const store = getOrCreateAccountStore(accountId);
    const session = await loadCurrentSession({
      accountId,
      sessionId,
      store,
      sessionPersistence
    });

    if (!session || isTerminalSessionStatus(session.status)) {
      throw new Error("DeskPilot could not find an active session for this realtime connection.");
    }

    if (role === "host" && session.deviceId && deviceId && session.deviceId !== deviceId) {
      throw new Error("DeskPilot blocked this realtime host because it does not match the saved device.");
    }

    return {
      authenticatedAccountId,
      accountId,
      sessionId,
      deviceId: deviceId || session.deviceId || null,
      role,
      qualityMode:
        qualityMode
        || normalizeTransportQualityMode(session.qualityMode || session.transportProfile?.qualityMode),
      requestedTransport
    };
  }

  function getOrCreateTransportSession({
    accountId,
    sessionId,
    deviceId = null,
    qualityMode = null,
    requestedTransport = "webrtc"
  }) {
    const sessionKey = createTransportSessionKey({
      accountId,
      sessionId
    });

    if (!transportSessions.has(sessionKey)) {
      const resolvedQualityMode = normalizeTransportQualityMode(qualityMode);
      transportSessions.set(sessionKey, {
        sessionKey,
        accountId,
        sessionId,
        deviceId,
        host: null,
        viewers: new Map(),
        requestedTransport: normalizeTransportProtocol(requestedTransport),
        activeTransport: "websocket",
        qualityMode: resolvedQualityMode,
        transportProfile: adaptTransportProfile({
          qualityMode: resolvedQualityMode
        }),
        transportMetrics: null,
        signalSequence: 0,
        lastFrameMessage: null,
        lastFrameAt: null,
        createdAt: now(),
        updatedAt: now()
      });
    }

    const session = transportSessions.get(sessionKey);

    if (deviceId && !session.deviceId) {
      session.deviceId = deviceId;
    }

    if (qualityMode && qualityMode !== session.qualityMode) {
      session.qualityMode = normalizeTransportQualityMode(qualityMode);
      session.transportProfile = adaptTransportProfile({
        qualityMode: session.qualityMode,
        metrics: session.transportMetrics
      });
      session.updatedAt = now();
    }

    if (requestedTransport) {
      session.requestedTransport = normalizeTransportProtocol(requestedTransport);
    }

    return session;
  }

  function registerTransportPeer({
    websocket,
    request,
    transportSession,
    connectionInfo
  }) {
    const peerId = createTransportPeerId();
    const roleRecord = {
      peerId,
      websocket,
      connectedAt: now(),
      deviceId: connectionInfo.deviceId,
      authenticatedAccountId: connectionInfo.authenticatedAccountId
    };

    if (connectionInfo.role === "host") {
      if (transportSession.host && transportSession.host.websocket !== websocket) {
        safeSendTransportMessage(transportSession.host.websocket, {
          type: "transport_error",
          body: {
            sessionId: transportSession.sessionId,
            message: "DeskPilot replaced the older host transport connection with a newer one."
          }
        });
        transportSession.host.websocket.close(4000, "DeskPilot replaced the host transport connection.");
      }

      transportSession.host = roleRecord;
    } else {
      transportSession.viewers.set(peerId, roleRecord);
    }

    transportSession.updatedAt = now();
    void persistTransportPresence({
      transportSession,
      state: "live"
    });
    safeSendTransportMessage(websocket, {
      type: "transport_ready",
      body: {
        sessionId: transportSession.sessionId,
        deviceId: transportSession.deviceId,
        role: connectionInfo.role,
        requestedTransport: transportSession.requestedTransport,
        activeTransport: transportSession.activeTransport,
        qualityMode: transportSession.qualityMode,
        transportProfile: transportSession.transportProfile,
        transportMetrics: transportSession.transportMetrics,
        viewerCount: transportSession.viewers.size,
        hostConnected: Boolean(transportSession.host)
      }
    });
    broadcastTransportStatus(transportSession);

    if (connectionInfo.role === "viewer" && transportSession.lastFrameMessage) {
      safeSendTransportMessage(websocket, transportSession.lastFrameMessage);
    }

    websocket.on("message", (buffer) => {
      handleTransportMessage({
        transportSession,
        role: connectionInfo.role,
        websocket,
        rawMessage: buffer.toString("utf8")
      });
    });

    websocket.on("close", () => {
      cleanupTransportPeer({
        transportSession,
        role: connectionInfo.role,
        peerId,
        websocket
      });
    });

    websocket.on("error", () => {
      cleanupTransportPeer({
        transportSession,
        role: connectionInfo.role,
        peerId,
        websocket
      });
    });
  }

  function handleTransportMessage({
    transportSession,
    role,
    websocket,
    rawMessage
  }) {
    let message;

    try {
      message = parseTransportMessage(rawMessage);
    } catch (error) {
      safeSendTransportMessage(websocket, {
        type: "transport_error",
        body: {
          sessionId: transportSession.sessionId,
          message: "DeskPilot could not read that realtime transport message."
        }
      });
      return;
    }

    if (message.type === "transport_signal") {
      const signalType = normalizeSessionSignalType(message.body?.signalType);

      if (!signalType) {
        safeSendTransportMessage(websocket, {
          type: "transport_error",
          body: {
            sessionId: transportSession.sessionId,
            message: "DeskPilot could not read that WebRTC signal message."
          }
        });
        return;
      }

      relayTransportSignal({
        transportSession,
        role,
        signalType,
        body: message.body
      });
      return;
    }

    if (message.type === "transport_media_state") {
      const nextTransport = normalizeTransportProtocol(
        message.body?.transportProtocol || message.body?.activeTransport
      );
      const mediaState = normalizeMediaState(message.body?.mediaState);

      transportSession.requestedTransport = normalizeTransportProtocol(
        message.body?.requestedTransport || transportSession.requestedTransport
      );
      if (role === "host" && message.body?.transportProfile) {
        const profile = normalizeTransportProfile(
          message.body.transportProfile,
          transportSession.qualityMode
        );
        transportSession.transportProfile = profile;
        if (profile?.qualityMode) {
          transportSession.qualityMode = normalizeTransportQualityMode(profile.qualityMode);
        }
      }
      if (role === "host" && message.body?.transportMetrics) {
        transportSession.transportMetrics = normalizeTransportMetrics(message.body.transportMetrics);
      }
      transportSession.activeTransport = mediaState === "connected"
        ? nextTransport
        : "websocket";
      transportSession.updatedAt = now();
      void persistTransportPresence({
        transportSession,
        state: transportSession.host ? "live" : "reconnecting"
      });
      broadcastTransportStatus(transportSession);
      return;
    }

    if (message.type === "transport_ping") {
      safeSendTransportMessage(websocket, {
        type: "transport_pong",
        body: {
          sessionId: transportSession.sessionId,
          at: now(),
          sentAtMs: readFiniteNumber(message.body?.sentAtMs)
        }
      });
      return;
    }

    if (message.type === "transport_quality") {
      const qualityMode = normalizeTransportQualityMode(message.body?.qualityMode);
      transportSession.qualityMode = qualityMode;
      transportSession.transportProfile = adaptTransportProfile({
        qualityMode,
        metrics: transportSession.transportMetrics
      });
      transportSession.updatedAt = now();
      void persistTransportPresence({
        transportSession,
        state: "live"
      });
      broadcastTransportStatus(transportSession);

      if (transportSession.host?.websocket && transportSession.host.websocket !== websocket) {
        safeSendTransportMessage(transportSession.host.websocket, {
          type: "transport_quality",
          body: {
            sessionId: transportSession.sessionId,
            qualityMode,
            transportProfile: transportSession.transportProfile
          }
        });
      }

      return;
    }

    if (role === "host") {
      if (message.type === "transport_frame") {
        transportSession.lastFrameMessage = {
          type: message.type,
          body: {
            ...message.body,
            sessionId: transportSession.sessionId,
            deviceId: transportSession.deviceId
          }
        };
        transportSession.lastFrameAt = now();
        transportSession.updatedAt = now();

        for (const viewer of transportSession.viewers.values()) {
          safeSendTransportMessage(viewer.websocket, transportSession.lastFrameMessage);
        }

        return;
      }

      if (message.type === "transport_pong") {
        transportSession.updatedAt = now();
        return;
      }

      return;
    }

    if (message.type === "transport_input") {
      if (!transportSession.host?.websocket) {
        safeSendTransportMessage(websocket, {
          type: "transport_error",
          body: {
            sessionId: transportSession.sessionId,
            message: "DeskPilot could not forward control because the host is offline."
          }
        });
        return;
      }

      safeSendTransportMessage(transportSession.host.websocket, {
        type: "transport_input",
        body: {
          ...message.body,
          sessionId: transportSession.sessionId
        }
      });
      return;
    }

  }

  function relayTransportSignal({
    transportSession,
    role,
    signalType,
    body
  }) {
    transportSession.signalSequence += 1;
    const message = {
      type: "transport_signal",
      body: {
        ...body,
        sessionId: transportSession.sessionId,
        deviceId: transportSession.deviceId,
        signalType,
        signalSequence: transportSession.signalSequence,
        sentAt: now(),
        sourceRole: role
      }
    };

    if (role === "host") {
      for (const viewer of transportSession.viewers.values()) {
        safeSendTransportMessage(viewer.websocket, message);
      }
      return;
    }

    if (transportSession.host?.websocket) {
      safeSendTransportMessage(transportSession.host.websocket, message);
    }
  }

  function cleanupTransportPeer({
    transportSession,
    role,
    peerId,
    websocket
  }) {
    if (role === "host" && transportSession.host?.websocket === websocket) {
      transportSession.host = null;
      transportSession.lastFrameMessage = null;
      transportSession.lastFrameAt = null;
    }

    if (role === "viewer") {
      transportSession.viewers.delete(peerId);
    }

    transportSession.updatedAt = now();
    broadcastTransportStatus(transportSession);

    if (!transportSession.host && transportSession.viewers.size === 0) {
      void persistTransportPresence({
        transportSession,
        state: "reconnecting"
      });
      transportSessions.delete(transportSession.sessionKey);
      return;
    }

    void persistTransportPresence({
      transportSession,
      state: transportSession.host ? "live" : "reconnecting"
    });
  }

  function broadcastTransportStatus(transportSession) {
    const message = {
      type: "transport_status",
      body: {
        sessionId: transportSession.sessionId,
        deviceId: transportSession.deviceId,
        activeTransport: transportSession.activeTransport,
        requestedTransport: transportSession.requestedTransport,
        qualityMode: transportSession.qualityMode,
        transportProfile: transportSession.transportProfile,
        transportMetrics: transportSession.transportMetrics,
        viewerCount: transportSession.viewers.size,
        hostConnected: Boolean(transportSession.host),
        lastFrameAt: transportSession.lastFrameAt
      }
    };

    if (transportSession.host?.websocket) {
      safeSendTransportMessage(transportSession.host.websocket, message);
    }

    for (const viewer of transportSession.viewers.values()) {
      safeSendTransportMessage(viewer.websocket, message);
    }
  }

  async function persistTransportPresence({
    transportSession,
    state
  }) {
    const hasFreshFrame = Boolean(transportSession.lastFrameAt);
    const reconnecting = state === "reconnecting";
    await updatePersistedSessionState({
      accountId: transportSession.accountId,
      sessionId: transportSession.sessionId,
      patch: {
        status: reconnecting ? "reconnecting" : "active",
        endedAt: reconnecting ? undefined : null,
        ...(reconnecting ? {
          qualityLabel: "recovering",
          captureState: "paused",
          controlState: "paused"
        } : {}),
        transportState: state,
        transportProtocol: transportSession.activeTransport,
        transportRequested: transportSession.requestedTransport,
        transportProfile: transportSession.transportProfile,
        transportMetrics: transportSession.transportMetrics,
        transportViewerCount: transportSession.viewers.size,
        transportHostConnected: Boolean(transportSession.host),
        lastTransportAt: now(),
        previewMessage:
          state === "live"
            ? hasFreshFrame
              ? transportSession.activeTransport === "webrtc"
                ? "DeskPilot is keeping the live remote session connected through the lower-latency WebRTC media path."
                : "DeskPilot is keeping the live remote session connected through the realtime transport path."
              : "DeskPilot connected the live session and is waiting for the first fresh host frame."
            : "DeskPilot is keeping the session state visible while the realtime transport reconnects."
      }
    });
  }

  function createTransportPeerId() {
    transportPeerSequence += 1;
    return `transport-peer-${transportPeerSequence}`;
  }
}

export function mapSignalingFailure(error) {
  const text = normalizeSignalingErrorText(error);

  if (includesSignalingPattern(text, ["permission-denied", "permission denied", "forbidden", "unauthorized"])) {
    return {
      title: "Session access was rejected",
      message: "DeskPilot could not open that session because the account or permission check failed.",
      nextStep: "Sign in with the correct account and try again."
    };
  }

  if (includesSignalingPattern(text, ["unavailable", "offline", "network", "timeout", "connection", "econnreset"])) {
    return {
      title: "Connection was lost",
      message: "DeskPilot lost the signaling path for this session.",
      nextStep: "Keep the host online while DeskPilot reconnects."
    };
  }

  return {
    title: "Session needs another try",
    message: "DeskPilot could not finish the signaling step yet.",
    nextStep: "Retry the session in a moment."
  };
}

function findSession(store, sessionId) {
  return store.getSnapshot().sessions.find((session) => session.sessionId === sessionId) || null;
}

function validateSessionJoin({ authenticatedAccountId, accountId, deviceId, sessionId }) {
  if (!authenticatedAccountId) {
    return rejection(401, "Sign-in is required before DeskPilot can join a session.");
  }

  if (authenticatedAccountId !== accountId) {
    return rejection(403, "This session belongs to a different account.");
  }

  if (!accountId || !deviceId || !sessionId) {
    return rejection(400, "DeskPilot needs an account, device, and session before it can connect.");
  }

  return null;
}

async function loadCurrentSession({ accountId, sessionId, store, sessionPersistence }) {
  const persistedSession = await sessionPersistence.loadSession({
    accountId,
    sessionId
  });

  return persistedSession || findSession(store, sessionId) || null;
}

function createPersistenceFailure({ accountId, store, error }) {
  const result = mapSignalingFailure(error);
  const syncSnapshot = typeof store.noteFailure === "function"
    ? store.noteFailure(error)
    : store.getSnapshot();

  return {
    ok: false,
    statusCode: signalingStatusCodeForError(error),
    result,
    session: null,
    syncStatus: syncSnapshot?.syncStatus
  };
}

function isStaleLiveSession(session, staleAfterMs, asOf) {
  if (!session || isTerminalSessionStatus(session.status)) {
    return false;
  }

  const referenceTime = session.lastSignalAt || session.updatedAt || session.startedAt;

  if (!referenceTime) {
    return false;
  }

  const lastSeen = new Date(referenceTime).getTime();
  const currentTime = new Date(asOf).getTime();

  if (!Number.isFinite(lastSeen) || !Number.isFinite(currentTime)) {
    return false;
  }

  return currentTime - lastSeen >= staleAfterMs;
}

function mergeSessionsForSweep(localSessions = [], persistedSessions = []) {
  const mergedSessions = new Map();

  for (const session of [...localSessions, ...persistedSessions]) {
    const currentSession = mergedSessions.get(session.sessionId);

    if (!currentSession || (session.updatedAt || "") >= (currentSession.updatedAt || "")) {
      mergedSessions.set(session.sessionId, session);
    }
  }

  return [...mergedSessions.values()];
}

function buildStaleSessionRecord({ accountId, session, asOf }) {
  const reconnecting = session.status === "reconnecting";

  return {
    ...session,
    ownerUid: session.ownerUid || accountId,
    status: "failed",
    previewMessage: reconnecting
      ? "DeskPilot stopped waiting for this reconnect after the host stayed offline too long."
      : "DeskPilot closed this stale session after the host stopped checking in.",
    errorCode: "session_stale",
    errorMessage: reconnecting
      ? "DeskPilot kept retrying this session reconnect until the stale timeout was reached."
      : "DeskPilot stopped seeing live session updates, so the session was closed.",
    endedAt: asOf,
    updatedAt: asOf
  };
}

function signalingStatusCodeForError(error) {
  const text = normalizeSignalingErrorText(error);

  if (includesSignalingPattern(text, ["permission-denied", "permission denied", "forbidden", "unauthorized"])) {
    return 403;
  }

  if (includesSignalingPattern(text, ["unavailable", "offline", "network", "timeout", "connection", "econnreset"])) {
    return 503;
  }

  return 500;
}

function createSessionPersistence({
  firestore = null,
  loadPersistedSession = null,
  listPersistedSessions = null,
  persistSession = null
}) {
  let resolvedFirestore = firestore;

  return {
    async loadSession({ accountId, sessionId }) {
      if (loadPersistedSession) {
        return loadPersistedSession({ accountId, sessionId });
      }

      const activeFirestore = ensureFirestore();
      const snapshot = await activeFirestore
        .collection("accounts")
        .doc(accountId)
        .collection("sessions")
        .doc(sessionId)
        .get();

      return snapshot.exists ? snapshot.data() : null;
    },
    async listSessions({ accountId }) {
      if (listPersistedSessions) {
        return listPersistedSessions({ accountId });
      }

      const activeFirestore = ensureFirestore();
      const snapshot = await activeFirestore
        .collection("accounts")
        .doc(accountId)
        .collection("sessions")
        .get();

      return snapshot.docs.map((documentSnapshot) => documentSnapshot.data());
    },
    async persistSession({ accountId, sessionId, session }) {
      if (persistSession) {
        await persistSession({ accountId, sessionId, session });
        return session;
      }

      const activeFirestore = ensureFirestore();
      await activeFirestore
        .collection("accounts")
        .doc(accountId)
        .collection("sessions")
        .doc(sessionId)
        .set(session);

      return session;
    }
  };

  function ensureFirestore() {
    if (!resolvedFirestore) {
      resolvedFirestore = createAdminFirestore();
    }

    return resolvedFirestore;
  }
}

function rejection(statusCode, message) {
  return {
    ok: false,
    statusCode,
    result: {
      title: statusCode === 401 ? "Sign-in is required" : "Session join was rejected",
      message,
      nextStep:
        statusCode === 401
          ? "Sign in with the account that owns this device, then try again."
          : "Use the correct signed-in account and try again."
    }
  };
}

function hasRuntimeSessionPatch(patch) {
  return [
    "captureState",
    "controlState",
    "qualityLabel",
    "previewMessage",
    "captureDriver",
    "controlDriver",
    "lastFrameAt",
    "frameSizeBytes",
    "transportState",
    "transportProtocol",
    "transportRequested",
    "transportMetrics",
    "transportViewerCount",
    "transportHostConnected",
    "lastTransportAt"
  ].some((key) => Object.hasOwn(patch, key));
}

function shouldForceReconnectStatus({
  currentStatus,
  patch
}) {
  if (isTerminalSessionStatus(currentStatus)) {
    return false;
  }

  if (patch.transportHostConnected === true || patch.transportState === "live") {
    return false;
  }

  return currentStatus !== "reconnecting"
    && (patch.controlState === "paused" || patch.qualityLabel === "recovering");
}

function missingStream() {
  return {
    ok: false,
    statusCode: 404,
    result: {
      title: "Screen stream was not found",
      message: "DeskPilot could not find that live screen stream.",
      nextStep: "Start a new stream and try again."
    }
  };
}

function normalizeSignalingErrorText(error) {
  if (typeof error === "string") {
    return error.toLowerCase();
  }

  if (error instanceof Error) {
    return `${error.name} ${error.message}`.toLowerCase();
  }

  if (error && typeof error === "object") {
    return `${error.code || ""} ${error.message || ""}`.toLowerCase();
  }

  return "";
}

function includesSignalingPattern(text, patterns) {
  return patterns.some((pattern) => text.includes(pattern));
}

function extractAuthenticatedAccountId(request) {
  const header = request.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }

  return header.slice("Bearer ".length).trim() || null;
}

function readStringQuery(requestUrl, key) {
  const value = requestUrl.searchParams.get(key);
  return value ? value.trim() : "";
}

function normalizeTransportQualityMode(value) {
  return transportQualityModes.includes(value)
    ? value
    : "balanced";
}

function normalizeTransportProfile(profile, fallbackQualityMode) {
  const baseProfile = resolveTransportProfile(
    normalizeTransportQualityMode(profile?.qualityMode || fallbackQualityMode)
  );

  if (!profile || typeof profile !== "object") {
    return baseProfile;
  }

  return {
    qualityMode: baseProfile.qualityMode,
    adaptiveTier: transportAdaptiveTiers.includes(profile.adaptiveTier)
      ? profile.adaptiveTier
      : baseProfile.adaptiveTier,
    frameIntervalMs: readPositiveInteger(profile.frameIntervalMs, baseProfile.frameIntervalMs),
    targetFps: readPositiveInteger(profile.targetFps, baseProfile.targetFps),
    imageQuality: clampNumber(profile.imageQuality, 0.25, 0.95, baseProfile.imageQuality),
    maxBitrateKbps: readPositiveInteger(profile.maxBitrateKbps, baseProfile.maxBitrateKbps),
    resolutionScale: clampNumber(profile.resolutionScale, 1, 4, baseProfile.resolutionScale)
  };
}

function normalizeTransportMetrics(metrics) {
  if (!metrics || typeof metrics !== "object") {
    return null;
  }

  const normalizedMetrics = {
    rttMs: readFiniteNumber(metrics.rttMs),
    availableOutgoingBitrateKbps: readFiniteNumber(metrics.availableOutgoingBitrateKbps),
    packetLossRatio: readRatio(metrics.packetLossRatio),
    inputDelayMs: readFiniteNumber(metrics.inputDelayMs),
    sampledAtMs: readFiniteNumber(metrics.sampledAtMs)
  };

  return Object.values(normalizedMetrics).some((value) => value !== null)
    ? normalizedMetrics
    : null;
}

function normalizeSessionSignalType(value) {
  return sessionSignalTypes.includes(value)
    ? value
    : null;
}

function normalizeMediaState(value) {
  switch (value) {
    case "connected":
    case "connecting":
    case "fallback":
    case "failed":
      return value;
    default:
      return "fallback";
  }
}

function readPositiveInteger(value, fallbackValue) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : fallbackValue;
}

function readFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : null;
}

function readRatio(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : null;
}

function clampNumber(value, min, max, fallbackValue) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallbackValue;
  }

  return Math.min(max, Math.max(min, value));
}

function createTransportSessionKey({
  accountId,
  sessionId
}) {
  return `${accountId}:${sessionId}`;
}

function buildTransportSnapshot(transportSession) {
  return {
    accountId: transportSession.accountId,
    sessionId: transportSession.sessionId,
    deviceId: transportSession.deviceId,
    activeTransport: transportSession.activeTransport,
    requestedTransport: transportSession.requestedTransport,
    qualityMode: transportSession.qualityMode,
    transportProfile: transportSession.transportProfile,
    transportMetrics: transportSession.transportMetrics,
    viewerCount: transportSession.viewers.size,
    hostConnected: Boolean(transportSession.host),
    lastFrameAt: transportSession.lastFrameAt,
    updatedAt: transportSession.updatedAt
  };
}

function safeSendTransportMessage(websocket, message) {
  if (!websocket || websocket.readyState !== 1) {
    return;
  }

  websocket.send(JSON.stringify(createTransportMessage(message)));
}

function applyBrowserCors(response) {
  response.setHeader("access-control-allow-origin", "*");
  response.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  response.setHeader("access-control-allow-headers", "authorization,content-type");
  response.setHeader("access-control-max-age", "600");
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(body));
}

function sendEmpty(response, statusCode) {
  response.writeHead(statusCode);
  response.end();
}

async function readJsonBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
