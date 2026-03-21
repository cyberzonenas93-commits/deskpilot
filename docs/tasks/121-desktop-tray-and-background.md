# Task: desktop-tray-and-background

Status: done
Depends on: desktop-ready-state
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`

Goal
Make the desktop app feel normal in daily use with tray or menu bar behavior, a background-running model, and a clear way back into the app.

Definition of done
- Closing the main window does not feel like the host disappeared unexpectedly.
- Tray or menu bar behavior is clear and easy to recover from.
- The app can keep running in the background while preserving trust and clarity.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Background behavior must feel deliberate, not sneaky.
- Completed on 2026-03-18 with hide-on-close window behavior, menu bar or tray recovery, and background-running guidance inside the ready state.
