# Task: signaling-session-persistence

Status: done
Depends on: firebase-runtime-config
Files: `deskpilot/services/signaling/*`, `deskpilot/packages/sync-engine/*`

Goal
Move session lifecycle ownership from in-memory signaling state into persisted account-scoped records.

Definition of done
- Signaling can create, update, and close session records in Firestore.
- Reconnect and disconnect paths update the persisted session state instead of only local memory.
- Join failures still return plain-English results.

Verification
- `npm --prefix deskpilot/services/signaling run build`
- Add signaling tests for persisted join, activate, reconnect, and stop paths.
- `npm --prefix deskpilot/services/signaling run test`

Notes
- `services/signaling` now persists join, active, reconnecting, and completed session states through Firestore or injected persistence callbacks.
- `/sessions/join` uses the persisted path, and the service tests now cover authenticated joins plus persisted lifecycle transitions.
