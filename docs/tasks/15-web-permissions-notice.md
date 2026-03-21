# Task: web-permissions-notice

Status: done
Depends on: ui-mobile-primitives, permissions-engine-defaults
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`, `deskpilot/packages/permissions-engine/*`

Goal
Create the always-visible permissions notice for prompt and session views.

Definition of done
- The notice is visible wherever permissions matter.
- Full permissions default to on, and that default is clearly explained.
- Degraded capability states still render friendly next steps.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for full-access, partial-access, and blocked notice states.
- `npm --prefix deskpilot/apps/web run test`
