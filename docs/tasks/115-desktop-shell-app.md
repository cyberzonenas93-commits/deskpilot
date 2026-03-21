# Task: desktop-shell-app

Status: done
Depends on: productization-queue
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/package.json`

Goal
Wrap the existing host runtimes in a real desktop app shell that can launch as a product instead of only as background Node logic.

Definition of done
- Both desktop packages have a launchable shell app entry point.
- The shell can show branded product UI and talk to the existing host runtime.
- The implementation stays thin and does not replace the existing host runtime logic.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- `npm --prefix deskpilot/apps/desktop-windows run build`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Thin shell first. Do not turn this into a platform rewrite.
- Completed on 2026-03-18 with Electron entry points, branded product shells, and host-runtime handoff in both desktop packages.
