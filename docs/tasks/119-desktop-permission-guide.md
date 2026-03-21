# Task: desktop-permission-guide

Status: done
Depends on: desktop-onboarding-wizard
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`

Goal
Explain capture and control permissions in plain English so the host feels safe and trustworthy during setup.

Definition of done
- The desktop app clearly shows which permissions are ready and which still need action.
- Full access being on by default for the owner remains visible.
- Missing permissions have helpful next steps instead of raw capability flags.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Keep permission copy reassuring, not alarming.
- Completed on 2026-03-18 with plain-English permission checkpoints and clear owner-visible full-access messaging in both desktop shells.
