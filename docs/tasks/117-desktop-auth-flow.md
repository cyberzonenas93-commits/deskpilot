# Task: desktop-auth-flow

Status: done
Depends on: desktop-shell-app
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/sync-engine/*`

Goal
Add a real desktop sign-up, login, logout, or account-link flow so the host app can be used without dropping into developer tooling.

Definition of done
- The desktop shell supports real account sign up and sign in, or a clearly working account-link flow.
- Helpful auth validation and password-reset guidance exist.
- Successful auth can hand the current account to the existing host runtime safely.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Keep the auth surface short, clear, and product-like.
- Completed on 2026-03-18 with desktop sign up, log in, password reset, profile persistence, logout, and helpful validation in both shells.
