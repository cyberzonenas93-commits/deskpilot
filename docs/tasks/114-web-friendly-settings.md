# Task: web-friendly-settings

Status: done
Depends on: web-onboarding-flow, web-navigation-shell
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`, `deskpilot/packages/sync-engine/*`

Goal
Add a plain-English settings and profile area so the account feels complete and understandable.

Definition of done
- The web app has a settings/profile screen with clear account information and friendly preferences.
- Users can adjust simple product preferences without touching raw ids or technical options.
- Settings integrate with the current account model cleanly.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- Keep the settings surface short and calm. Only expose controls a normal user can understand.
- Completed on 2026-03-18 by turning Settings into a real product screen that saves profile details and prompt preferences through the existing user, account, and app settings docs.
