# Task: web-session-sync

Status: done
Depends on: web-remote-session-shell, sync-engine
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Connect the web session shell to the shared sync engine.

Definition of done
- Session state persists and reloads through the shared sync API.
- Reconnect and stale-session behavior are deterministic.
- The UI never depends on in-memory-only session state.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add sync tests for refresh, reconnect, and stale local data recovery.
