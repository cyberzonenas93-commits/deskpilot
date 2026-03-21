# Task: windows-live-presence

Status: done
Depends on: firebase-device-presence-writes
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/sync-engine/*`

Goal
Give the Windows host a real persisted presence loop instead of a one-shot local registration.

Definition of done
- The Windows host can register, refresh heartbeat, and expose online state through Firestore-backed writes.
- Reconnect behavior is explicit when the network drops.
- Device status stays account-scoped and readable from the web product.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- Add Windows host tests for initial registration, heartbeat refresh, and offline retry states.
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Windows now has a real owner-scoped host presence loop with start, heartbeat, and offline retry handling on top of persisted device writes.
- The Windows host and streaming shell now surface readable host-status state without exposing sync internals.
