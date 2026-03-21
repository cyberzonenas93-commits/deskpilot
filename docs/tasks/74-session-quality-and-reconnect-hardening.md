# Task: session-quality-and-reconnect-hardening

Status: done
Depends on: mac-remote-session-hardening, windows-remote-session-hardening, browser-remote-control-ux-hardening
Files: `deskpilot/services/signaling/*`, `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/docs/*`

Goal
Improve session-quality and reconnect state so browser, signaling, and host runtimes agree more clearly about live control health.

Definition of done
- Shared session records carry clearer quality, capture, and control state where this phase needs it.
- Reconnect state becomes less ambiguous across browser and host surfaces.
- Tests cover the new session-quality and reconnect behavior.

Verification
- `npm --prefix deskpilot/services/signaling run test`
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Shared session records now refresh `lastSignalAt` when runtime-quality patches land and can normalize a paused/recovering runtime into reconnecting state.
- Browser session summaries now surface the same reconnect and runtime-health story that the native hosts persist, so session and control screens no longer diverge as much during degraded live work.
