# Task: mac-runtime-hardening

Status: done
Depends on: mac-live-session-runtime, stale-session-cleanup
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/services/signaling/*`, `deskpilot/packages/sync-engine/*`

Goal
Harden the macOS host runtime without rewriting its current session foundations.

Definition of done
- Reconnect, panic disconnect, and startup messaging are clearer and safer.
- The runtime refreshes or recovers persisted session state more cleanly after interruptions.
- Tests cover the main recovery paths introduced by this task.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- `npm --prefix deskpilot/apps/desktop-mac run test`

Notes
- The mac live-session runtime now recovers a persisted unfinished session on startup instead of blindly re-announcing it, which keeps reconnect behavior safer after interruptions.
- The mac runtime now also supports a panic-disconnect path that closes the session cleanly with clearer safety copy while clearing the live control path.
