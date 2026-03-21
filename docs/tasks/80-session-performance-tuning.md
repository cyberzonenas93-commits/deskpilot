# Task: session-performance-tuning

Status: done
Depends on: browser-frame-render-loop, input-low-latency-loop
Files: `deskpilot/services/signaling/*`, `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`

Goal
Improve live session smoothness, reconnect handling, and runtime health signals after the initial realtime transport lands.

Definition of done
- Hosts and browser share clearer live transport health and reconnect timing.
- Session drift, paused states, and reconnect transitions are harder to misread.
- The runtime avoids obvious frame backlog or stale-view buildup during active sessions.
- Performance signals remain visible without surfacing raw transport noise.

Verification
- `npm --prefix deskpilot/services/signaling run test`
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Prefer practical throttling and cleanup over broad performance abstractions.
