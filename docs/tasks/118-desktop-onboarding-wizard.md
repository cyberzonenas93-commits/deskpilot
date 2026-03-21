# Task: desktop-onboarding-wizard

Status: done
Depends on: desktop-welcome-screen, desktop-auth-flow
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/ui/*`

Goal
Guide the user through device naming, account connection, and the next permission steps inside the desktop shell.

Definition of done
- The desktop app has a readable onboarding flow instead of isolated status pages.
- Users can name the device and understand the next setup step.
- The onboarding makes clear progress toward “DeskPilot is ready”.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Prefer a short guided sequence over a settings-heavy wizard.
- Completed on 2026-03-18 with device naming, staged onboarding progress, and return-to-ready behavior for previously configured hosts.
