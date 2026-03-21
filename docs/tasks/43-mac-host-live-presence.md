# Task: mac-host-live-presence

Status: done
Depends on: firebase-device-presence-writes
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/packages/sync-engine/*`

Goal
Give the macOS host a real persisted presence loop instead of a one-shot local registration.

Definition of done
- The mac host can register, refresh heartbeat, and expose online state through Firestore-backed writes.
- Reconnect behavior is explicit and user-facing when the network drops.
- Device status stays account-scoped and safe to read from the web product.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- Add mac host tests for initial registration, heartbeat refresh, and offline retry states.
- `npm --prefix deskpilot/apps/desktop-mac run test`

Notes
- `apps/desktop-mac` now exposes `syncMacHostPresence` and `createMacHostPresenceRuntime` so the host can register, refresh heartbeats, and move into a reconnecting retry state without losing account scoping.
- Heartbeat writes keep `lastHeartbeatAt`, `currentQueueItemId`, and `currentSessionId` fresh in the persisted device record while offline transitions stay visible in the local host state.
