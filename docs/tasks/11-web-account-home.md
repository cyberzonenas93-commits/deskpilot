# Task: web-account-home

Status: done
Depends on: web-auth-shell, shared-types-core
Files: `deskpilot/apps/web/*`, `deskpilot/packages/shared-types/*`

Goal
Create the simple account home view with device and session summaries.

Definition of done
- The account home shows high-level device and session counts.
- Empty states explain the next step in plain-English.
- The page stays lightweight and mobile-friendly.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add page tests for empty, partial, and populated account states.
- `npm --prefix deskpilot/apps/web run test`
