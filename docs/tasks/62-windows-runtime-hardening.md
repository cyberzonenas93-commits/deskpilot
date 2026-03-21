# Task: windows-runtime-hardening

Status: done
Depends on: windows-live-session-runtime, stale-session-cleanup, stale-device-cleanup
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/services/signaling/*`, `deskpilot/packages/sync-engine/*`

Goal
Harden the Windows host runtime without widening it into a platform rewrite.

Definition of done
- Reconnect, disconnect, and startup behavior are clearer and safer.
- The runtime keeps persisted device and session state aligned after interruptions.
- Tests cover the main recovery paths introduced by this task.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- The Windows live-session runtime now recovers an unfinished persisted session on startup instead of re-announcing it blindly, which keeps startup and reconnect behavior safer after interruptions.
- The Windows runtime now also supports a panic-disconnect path that closes the session cleanly with clearer safety copy while clearing the live control path.
