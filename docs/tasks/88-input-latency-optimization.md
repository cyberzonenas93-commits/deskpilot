# Task: input-latency-optimization

Status: done
Depends on: hybrid-transport-layer
Files: `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/protocol/*`

Goal
Reduce live control delay by preferring the lower-latency transport path for input while keeping DeskPilot permissions and reconnect safety authoritative.

Definition of done
- Browser input prefers the lower-latency live session path when it is available.
- Pointer, keyboard, and scroll handling remain permission-gated and reconnect-aware.
- The browser and hosts surface blocked, view-only, and reconnect states clearly when low-latency control is not available.

Verification
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Keep the first optimization practical. Lower delay matters more than broad control-surface redesign.
