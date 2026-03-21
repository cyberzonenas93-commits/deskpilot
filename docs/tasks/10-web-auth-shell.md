# Task: web-auth-shell

Status: done
Depends on: ui-mobile-primitives, firestore-rules
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`

Goal
Create the web auth shell and signed-in account boundary.

Definition of done
- The web app has clear signed-out and signed-in shells.
- Auth failures render plain-English guidance.
- The shell does not expose remote control until an account is ready.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add auth-shell tests for signed-out, loading, and signed-in states.
- `npm --prefix deskpilot/apps/web run test`
