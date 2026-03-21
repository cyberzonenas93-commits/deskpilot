# Task: desktop-ready-state

Status: done
Depends on: desktop-permission-guide
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/sync-engine/*`

Goal
Show a clear “DeskPilot is ready” success state once the device is connected, named, and able to keep its host presence online.

Definition of done
- The desktop app has a calm success state for a ready host.
- Ready, reconnecting, and needs-attention states are easy to distinguish.
- Device naming and host status stay visible after onboarding finishes.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- This is the state a non-technical user should trust at a glance.
- Completed on 2026-03-18 with calm ready, reconnecting, and needs-attention copy plus visible device naming and workspace status.
