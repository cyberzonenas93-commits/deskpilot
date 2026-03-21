# Task: desktop-welcome-screen

Status: done
Depends on: desktop-shell-app
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`

Goal
Make the first desktop launch feel welcoming, safe, and easy to understand.

Definition of done
- The desktop shell shows a splash or welcome screen with clear product copy.
- The welcome state explains what DeskPilot does and what the user should do first.
- The copy avoids developer jargon and log-style presentation.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- This is a trust-building screen. Keep it minimal and calm.
- Completed on 2026-03-18 with calm welcome copy, first-run stage guidance, and “continue” flow in both desktop shells.
