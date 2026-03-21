export type ProtocolVersion = "1";
export type ProtocolMessageKind =
  | "command"
  | "prompt_request"
  | "prompt_response"
  | "session_signal"
  | "remote_control";
export type TransportRole = "host" | "viewer";
export type TransportMessageType =
  | "transport_ready"
  | "transport_status"
  | "transport_frame"
  | "transport_input"
  | "transport_quality"
  | "transport_signal"
  | "transport_media_state"
  | "transport_error"
  | "transport_ping"
  | "transport_pong";
export type TransportProtocol = "webrtc" | "websocket";
export type TransportQualityMode = "low" | "balanced" | "high";
export type TransportAdaptiveTier = "steady" | "degraded" | "healthy";
export interface TransportIceServer {
  urls: string[];
  username?: string;
  credential?: string;
}
export interface TransportProfile {
  qualityMode: TransportQualityMode;
  adaptiveTier: TransportAdaptiveTier;
  frameIntervalMs: number;
  targetFps: number;
  imageQuality: number;
  maxBitrateKbps: number;
  resolutionScale: number;
}
export interface TransportQualityMetrics {
  rttMs?: number | null;
  availableOutgoingBitrateKbps?: number | null;
  packetLossRatio?: number | null;
}
export type CommandType =
  | "register_device"
  | "refresh_device"
  | "run_prompt"
  | "start_session"
  | "end_session"
  | "capture_screen"
  | "send_input"
  | "browse_files"
  | "upload_file";
export type SessionSignalType = "offer" | "answer" | "ice_candidate" | "heartbeat" | "session_state";
export type RemoteControlAction =
  | "pointer_move"
  | "pointer_down"
  | "pointer_up"
  | "scroll"
  | "key_down"
  | "key_up";
export type PromptMode = "guided" | "quick_reply" | "handoff";
export type ResultKind = "success" | "info" | "warning" | "error";

export interface PlainEnglishResultPayload {
  kind: ResultKind;
  title: string;
  message: string;
  nextStep: string | null;
  details: string[];
}

export interface ProtocolEnvelope<TKind extends ProtocolMessageKind, TPayload> {
  version: ProtocolVersion;
  kind: TKind;
  messageId: string;
  accountId: string;
  deviceId: string | null;
  sessionId: string | null;
  createdAt: string;
  payload: TPayload;
}

export interface CommandPayload {
  commandType: CommandType;
  summary: string;
  args: Record<string, unknown>;
}

export interface PromptRequestPayload {
  mode: PromptMode;
  prompt: string;
  queueItemId: string | null;
}

export interface PromptResponsePayload {
  responseText: string;
  result: PlainEnglishResultPayload;
}

export interface SessionSignalPayload {
  type: SessionSignalType;
  body: string;
}

export interface RemoteControlPayload {
  action: RemoteControlAction;
  x: number | null;
  y: number | null;
  deltaX: number | null;
  deltaY: number | null;
  key: string | null;
}

export interface TransportMessage<TType extends TransportMessageType = TransportMessageType> {
  version: ProtocolVersion;
  type: TType;
  body: Record<string, unknown>;
}

export type CommandEnvelope = ProtocolEnvelope<"command", CommandPayload>;
export type PromptRequestEnvelope = ProtocolEnvelope<"prompt_request", PromptRequestPayload>;
export type PromptResponseEnvelope = ProtocolEnvelope<"prompt_response", PromptResponsePayload>;
export type SessionSignalEnvelope = ProtocolEnvelope<"session_signal", SessionSignalPayload>;
export type RemoteControlEnvelope = ProtocolEnvelope<"remote_control", RemoteControlPayload>;
export type AnyProtocolEnvelope =
  | CommandEnvelope
  | PromptRequestEnvelope
  | PromptResponseEnvelope
  | SessionSignalEnvelope
  | RemoteControlEnvelope;

export declare const protocolVersion: ProtocolVersion;
export declare const protocolMessageKinds: readonly ProtocolMessageKind[];
export declare const transportRoles: readonly TransportRole[];
export declare const transportMessageTypes: readonly TransportMessageType[];
export declare const transportProtocols: readonly TransportProtocol[];
export declare const defaultTransportIceServers: readonly TransportIceServer[];
export declare const transportQualityModes: readonly TransportQualityMode[];
export declare const transportAdaptiveTiers: readonly TransportAdaptiveTier[];
export declare const commandTypes: readonly CommandType[];
export declare const sessionSignalTypes: readonly SessionSignalType[];
export declare const remoteControlActions: readonly RemoteControlAction[];

export declare function createEnvelope<TKind extends ProtocolMessageKind, TPayload>(input: {
  kind: TKind;
  accountId: string;
  deviceId?: string | null;
  sessionId?: string | null;
  messageId: string;
  createdAt: string;
  payload: TPayload;
}): ProtocolEnvelope<TKind, TPayload>;

export declare function serializeEnvelope(envelope: AnyProtocolEnvelope): string;
export declare function parseEnvelope(input: string | AnyProtocolEnvelope): AnyProtocolEnvelope;
export declare function createTransportMessage<TType extends TransportMessageType>(input: {
  type: TType;
  body?: Record<string, unknown>;
}): TransportMessage<TType>;
export declare function parseTransportMessage(input: string | TransportMessage): TransportMessage;
export declare function resolveTransportIceServers(input?: {
  rawIceServers?: string | TransportIceServer | TransportIceServer[] | null;
  env?: Record<string, string | null | undefined>;
  includeDefaultStun?: boolean;
}): TransportIceServer[];
export declare function resolveTransportProfile(qualityMode?: TransportQualityMode): TransportProfile;
export declare function adaptTransportProfile(input?: {
  qualityMode?: TransportQualityMode;
  metrics?: TransportQualityMetrics | null;
}): TransportProfile;
export declare function createTransportUrl(input: {
  origin: string;
  accountId: string;
  sessionId: string;
  role: TransportRole;
  authenticatedAccountId?: string;
  deviceId?: string | null;
  qualityMode?: TransportQualityMode;
  requestedTransport?: TransportProtocol;
}): string;
export declare function normalizeTransportProtocol(value: string | null | undefined): TransportProtocol;
