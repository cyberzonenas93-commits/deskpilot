# Task: mac-input-control

Status: done
Depends on: mac-streaming-base, mac-permissions-check
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/packages/permissions-engine/*`

Goal
Add bounded mouse and keyboard control hooks for macOS remote sessions.

Definition of done
- Input control stays behind the permission checks.
- The app can accept bounded input events from the session layer.
- Any blocked input state shows a clear next step.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- Add tests for allowed input, denied input, and revoked-permission behavior.
