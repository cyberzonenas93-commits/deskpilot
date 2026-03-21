# Task: product-ux-smoke-checks

Status: done
Depends on: web-onboarding-flow, web-empty-states, web-navigation-shell, web-friendly-settings, desktop-tray-and-background
Files: `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/docs/*`, `deskpilot/scripts/*`

Goal
Add focused product smoke checks so the new onboarding, auth, navigation, and desktop shell flows stay stable.

Definition of done
- The web and desktop product layers have smoke or test coverage for their key first-run flows.
- The top-level validation path includes the new product UX checks.
- Memory and build log reflect the completed productization slice.

Verification
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`
- `npm --prefix deskpilot run queue:validate`

Notes
- Prefer focused smoke checks over broad UI churn.
- Completed on 2026-03-18 with `smoke:product-ux` plus release-suite coverage for web and desktop first-run flows.
