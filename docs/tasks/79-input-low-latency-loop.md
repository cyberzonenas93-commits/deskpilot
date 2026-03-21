# Task: input-low-latency-loop

Status: done
Depends on: frame-transport-layer
Files: `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/protocol/*`

Goal
Route browser keyboard, pointer, and scroll input through the realtime session path with lower latency and clearer runtime behavior.

Definition of done
- The browser can send bounded control events over the live transport for an active session.
- Hosts apply those events through the existing permission-gated native input paths.
- Control-state failures, paused sessions, and permission blocks remain visible in plain English.
- The control loop avoids duplicate or stale input dispatch during reconnect transitions.

Verification
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Keep DeskPilot permissions authoritative; lower latency must not bypass safety checks.
