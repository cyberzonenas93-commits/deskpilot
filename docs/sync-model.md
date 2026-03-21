# DeskPilot Sync Model

## Source Of Truth
- Firestore is the durable source of truth for account-scoped device, queue, session, and upload state.
- `packages/sync-engine` keeps a small in-memory view for rendering and retry handling, but that cache must be derived from persisted records.
- The hosted web shell is exported from those same renderer paths, so the deploy build stays aligned with the sync model.

## Account Snapshot Shape
- Account summary comes from `/accounts/{accountId}` plus owner-scoped subcollections.
- Devices are read from `/accounts/{accountId}/devices`.
- Queue items are read from `/accounts/{accountId}/queueItems`.
- Sessions are read from `/accounts/{accountId}/sessions`.
- Uploads and artifacts are read from `/accounts/{accountId}/uploads`.

## Write Ownership
- Owner clients can create prompt queue items and safe device updates allowed by Firestore rules.
- Host runtimes update their own device presence, heartbeat, and current assignment state.
- Service-side code owns authoritative session lifecycle writes where rules are intentionally read-only for clients.
- Agent execution writes queue progress, queue events, and final result summaries.
- Queue claiming is lease-aware. Active leases are respected, and expired leases can be reclaimed by the bounded agent executor.
- The signaling service can sweep stale live sessions into a visible failed state so reconnect loops do not linger forever.
- Live transport quality and transport-protocol changes still echo back through signaling so persisted session state stays authoritative even when the browser and host are using a faster control path.

## Transport Sync
- `/transport` stays the control-plane websocket for session coordination, fallback frames, and bounded reconnect behavior.
- WebRTC offer, answer, and ICE messages flow through that websocket and should be treated as ephemeral transport state, not the long-term source of truth.
- Persisted session records should still expose the currently requested transport, the active transport, quality label, and updated signal timestamps so browser history and host views stay aligned.

## UI Contract
- Every sync surface must expose a plain-English summary for loading, retry, success, and failure states.
- Raw technical details may exist in event payloads, but only behind expandable controls.
- Missing data must render as a safe empty state, not a crash or silent blank screen.

## Runtime Rules
- Keep queries owner-scoped and index-backed.
- Prefer a small number of predictable listeners over many one-off reads.
- Treat reconnection as normal: keep last known snapshot, mark the sync state clearly, and replay updates when the connection returns.
- Keep user-facing summaries short. Secondary timing, ids, and technical detail belong behind disclosures.
- Prefer the lower-latency WebRTC lane for active remote control, but keep websocket fallback visible and safe when the media path is not healthy.
