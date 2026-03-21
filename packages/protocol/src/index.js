export const protocolVersion = "1";
export const protocolMessageKinds = Object.freeze([
  "command",
  "prompt_request",
  "prompt_response",
  "session_signal",
  "remote_control"
]);
export const transportRoles = Object.freeze([
  "host",
  "viewer"
]);
export const transportMessageTypes = Object.freeze([
  "transport_ready",
  "transport_status",
  "transport_frame",
  "transport_input",
  "transport_quality",
  "transport_signal",
  "transport_media_state",
  "transport_error",
  "transport_ping",
  "transport_pong"
]);
export const transportProtocols = Object.freeze([
  "webrtc",
  "websocket"
]);
export const defaultTransportIceServers = Object.freeze([
  Object.freeze({
    urls: Object.freeze(["stun:stun.l.google.com:19302"])
  })
]);
export const transportQualityModes = Object.freeze([
  "low",
  "balanced",
  "high"
]);
export const transportAdaptiveTiers = Object.freeze([
  "steady",
  "degraded",
  "healthy"
]);
export const commandTypes = Object.freeze([
  "register_device",
  "refresh_device",
  "run_prompt",
  "start_session",
  "end_session",
  "capture_screen",
  "send_input",
  "browse_files",
  "upload_file"
]);
export const sessionSignalTypes = Object.freeze([
  "offer",
  "answer",
  "ice_candidate",
  "heartbeat",
  "session_state"
]);
export const remoteControlActions = Object.freeze([
  "pointer_move",
  "pointer_down",
  "pointer_up",
  "scroll",
  "key_down",
  "key_up"
]);

export function createEnvelope({
  kind,
  accountId,
  deviceId = null,
  sessionId = null,
  messageId,
  createdAt,
  payload
}) {
  return {
    version: protocolVersion,
    kind,
    messageId,
    accountId,
    deviceId,
    sessionId,
    createdAt,
    payload
  };
}

export function serializeEnvelope(envelope) {
  return JSON.stringify(envelope);
}

export function parseEnvelope(input) {
  const envelope = typeof input === "string" ? JSON.parse(input) : input;

  if (envelope.version !== protocolVersion) {
    throw new Error(`Unsupported protocol version: ${envelope.version}`);
  }

  if (!protocolMessageKinds.includes(envelope.kind)) {
    throw new Error(`Unsupported protocol message kind: ${envelope.kind}`);
  }

  return envelope;
}

export function createTransportMessage({
  type,
  body = {}
}) {
  if (!transportMessageTypes.includes(type)) {
    throw new Error(`Unsupported transport message type: ${type}`);
  }

  return {
    version: protocolVersion,
    type,
    body
  };
}

export function parseTransportMessage(input) {
  const message = typeof input === "string" ? JSON.parse(input) : input;

  if (message.version !== protocolVersion) {
    throw new Error(`Unsupported protocol version: ${message.version}`);
  }

  if (!transportMessageTypes.includes(message.type)) {
    throw new Error(`Unsupported transport message type: ${message.type}`);
  }

  return message;
}

export function resolveTransportIceServers({
  rawIceServers = null,
  env = {},
  includeDefaultStun = true
} = {}) {
  const explicitIceServers = normalizeTransportIceServers(rawIceServers);

  if (explicitIceServers.length > 0) {
    return explicitIceServers;
  }

  const resolvedIceServers = [];
  const stunUrls = parseIceServerUrls(env.DESKPILOT_STUN_URLS);
  const turnUrls = parseIceServerUrls(env.DESKPILOT_TURN_URLS);
  const turnUsername = readNonEmptyString(env.DESKPILOT_TURN_USERNAME);
  const turnCredential = readNonEmptyString(env.DESKPILOT_TURN_CREDENTIAL);

  if (stunUrls.length > 0) {
    resolvedIceServers.push({
      urls: stunUrls
    });
  } else if (includeDefaultStun) {
    resolvedIceServers.push(...defaultTransportIceServers);
  }

  if (turnUrls.length > 0 && turnUsername && turnCredential) {
    resolvedIceServers.push({
      urls: turnUrls,
      username: turnUsername,
      credential: turnCredential
    });
  }

  return normalizeTransportIceServers(resolvedIceServers);
}

export function resolveTransportProfile(qualityMode = "balanced") {
  switch (qualityMode) {
    case "low":
      return {
        qualityMode: "low",
        adaptiveTier: "steady",
        frameIntervalMs: 600,
        targetFps: 2,
        imageQuality: 0.45,
        maxBitrateKbps: 320,
        resolutionScale: 2
      };
    case "high":
      return {
        qualityMode: "high",
        adaptiveTier: "steady",
        frameIntervalMs: 140,
        targetFps: 7,
        imageQuality: 0.82,
        maxBitrateKbps: 1800,
        resolutionScale: 1
      };
    case "balanced":
    default:
      return {
        qualityMode: "balanced",
        adaptiveTier: "steady",
        frameIntervalMs: 280,
        targetFps: 4,
        imageQuality: 0.65,
        maxBitrateKbps: 900,
        resolutionScale: 1.35
      };
  }
}

export function adaptTransportProfile({
  qualityMode = "balanced",
  metrics = null
} = {}) {
  const baseProfile = resolveTransportProfile(qualityMode);
  const rttMs = readFiniteNumber(metrics?.rttMs);
  const availableOutgoingBitrateKbps = readFiniteNumber(metrics?.availableOutgoingBitrateKbps);
  const packetLossRatio = readFiniteNumber(metrics?.packetLossRatio);
  const hasMetrics =
    Number.isFinite(rttMs)
    || Number.isFinite(availableOutgoingBitrateKbps)
    || Number.isFinite(packetLossRatio);

  if (!hasMetrics) {
    return baseProfile;
  }

  const networkIsConstrained =
    (Number.isFinite(rttMs) && rttMs >= 260)
    || (Number.isFinite(packetLossRatio) && packetLossRatio >= 0.08)
    || (Number.isFinite(availableOutgoingBitrateKbps)
      && availableOutgoingBitrateKbps <= baseProfile.maxBitrateKbps * 0.75);

  if (networkIsConstrained) {
    const constrainedBitrate = Number.isFinite(availableOutgoingBitrateKbps)
      ? Math.round(Math.max(220, Math.min(baseProfile.maxBitrateKbps, availableOutgoingBitrateKbps * 0.9)))
      : Math.round(baseProfile.maxBitrateKbps * 0.7);

    return {
      ...baseProfile,
      adaptiveTier: "degraded",
      frameIntervalMs: Math.round(baseProfile.frameIntervalMs * 1.35),
      targetFps: Math.max(1, baseProfile.targetFps - 1),
      imageQuality: roundTransportNumber(Math.max(0.35, baseProfile.imageQuality - 0.1)),
      maxBitrateKbps: constrainedBitrate,
      resolutionScale: roundTransportNumber(Math.min(3, Math.max(baseProfile.resolutionScale, baseProfile.resolutionScale + 0.5)))
    };
  }

  const networkIsHealthy =
    (!Number.isFinite(rttMs) || rttMs <= 90)
    && (!Number.isFinite(packetLossRatio) || packetLossRatio <= 0.02)
    && (!Number.isFinite(availableOutgoingBitrateKbps)
      || availableOutgoingBitrateKbps >= baseProfile.maxBitrateKbps * 1.25);

  if (networkIsHealthy) {
    return {
      ...baseProfile,
      adaptiveTier: "healthy",
      frameIntervalMs: Math.max(110, Math.round(baseProfile.frameIntervalMs * 0.85)),
      targetFps: Math.min(baseProfile.targetFps + 1, qualityMode === "high" ? 8 : 7),
      imageQuality: roundTransportNumber(Math.min(0.88, baseProfile.imageQuality + 0.05)),
      maxBitrateKbps: Math.round(baseProfile.maxBitrateKbps * 1.15),
      resolutionScale: roundTransportNumber(Math.max(1, baseProfile.resolutionScale - 0.2))
    };
  }

  return baseProfile;
}

export function createTransportUrl({
  origin,
  accountId,
  sessionId,
  role,
  authenticatedAccountId = accountId,
  deviceId = null,
  qualityMode = "balanced",
  requestedTransport = "webrtc"
}) {
  if (!origin || !accountId || !sessionId || !role) {
    throw new Error("DeskPilot needs an origin, account, session, and role before it can open realtime transport.");
  }

  const url = new URL("/transport", origin);
  url.searchParams.set("accountId", accountId);
  url.searchParams.set("sessionId", sessionId);
  url.searchParams.set("role", role);
  url.searchParams.set("authAccountId", authenticatedAccountId);
  url.searchParams.set("qualityMode", normalizeTransportQualityMode(qualityMode));
  url.searchParams.set("requestedTransport", normalizeTransportProtocol(requestedTransport));

  if (deviceId) {
    url.searchParams.set("deviceId", deviceId);
  }

  return url.toString().replace(/^http/i, "ws");
}

function normalizeTransportQualityMode(value) {
  return transportQualityModes.includes(value)
    ? value
    : "balanced";
}

export function normalizeTransportProtocol(value) {
  return transportProtocols.includes(value)
    ? value
    : "websocket";
}

function normalizeTransportIceServers(value) {
  const rawServers = normalizeIceServerList(value);
  const normalizedServers = [];

  for (const entry of rawServers) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const urls = parseIceServerUrls(entry.urls);

    if (urls.length === 0) {
      continue;
    }

    const normalizedServer = {
      urls
    };
    const username = readNonEmptyString(entry.username);
    const credential = readNonEmptyString(entry.credential);

    if (username) {
      normalizedServer.username = username;
    }

    if (credential) {
      normalizedServer.credential = credential;
    }

    normalizedServers.push(normalizedServer);
  }

  return normalizedServers;
}

function readFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : Number.NaN;
}

function roundTransportNumber(value) {
  return Math.round(value * 100) / 100;
}

function normalizeIceServerList(value) {
  if (!value) {
    return [];
  }

  if (typeof value === "string") {
    try {
      return normalizeIceServerList(JSON.parse(value));
    } catch {
      return [];
    }
  }

  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === "object") {
    return [value];
  }

  return [];
}

function parseIceServerUrls(value) {
  if (Array.isArray(value)) {
    return value
      .map((entry) => readNonEmptyString(entry))
      .filter(Boolean);
  }

  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  return [];
}

function readNonEmptyString(value) {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : null;
}
