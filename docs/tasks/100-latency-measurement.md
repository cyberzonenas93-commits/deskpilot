# Task: latency-measurement

Status: done
Depends on: adaptive-bitrate-system
Files: `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/services/signaling/*`, `deskpilot/packages/protocol/*`

Goal
Measure the live session path well enough that DeskPilot can reason about RTT, frame delay, and input delay internally.

Definition of done
- Browser and host runtimes track bounded transport metrics during active sessions.
- The signaling transport snapshot includes latency-friendly runtime metrics.
- Metrics are available to tests or smoke coverage without widening the UI.

Verification
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`
- `npm --prefix deskpilot/services/signaling run test`

Notes
- Expose metrics internally first. Keep the live UI copy stable in this phase.
- Completed on 2026-03-18 after adding browser-side frame and websocket RTT helpers, threading host-measured input delay and sampled WebRTC metrics into live transport state, and keeping those metrics visible in signaling snapshots without widening the UI.
