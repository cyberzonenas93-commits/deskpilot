# Task: web-landing-and-auth

Status: done
Depends on: productization-queue
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`, `deskpilot/packages/sync-engine/*`

Goal
Turn the live browser runtime into a real product entry point with a landing page, sign up, login, forgot password, validation, and friendly auth errors.

Definition of done
- Signed-out users see a real landing page instead of a single utility card.
- Email sign up, email login, password reset, and helpful validation all work in the browser runtime.
- Friendly auth errors stay plain-English and do not expose raw Firebase jargon.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- Keep Google or emulator sign-in as an optional path if it already exists, but email-first product UX should be complete.
- Completed on 2026-03-18 with a real landing page, route-aware email auth forms, password reset, and friendlier browser auth error handling on top of the existing live Firebase runtime.
