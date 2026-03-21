# Task: mac-permissions-check

Status: done
Depends on: mac-host-shell, permissions-engine-defaults
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/packages/permissions-engine/*`

Goal
Create the macOS permission-check surface and notice flow.

Definition of done
- The app evaluates required platform capabilities.
- The UI explains the default full-access posture and any blocked capabilities.
- Permission states are phrased for normal users, not admins.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- Add tests for full-access, partial-access, and blocked macOS states.
