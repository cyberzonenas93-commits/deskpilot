# Task: web-navigation-shell

Status: done
Depends on: web-landing-and-auth, web-empty-states
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`

Goal
Give the browser app a product-grade information architecture with clear navigation between home, devices, prompt, remote control, files, history, and settings.

Definition of done
- The navigation feels like a product shell instead of a route list.
- Home, devices, prompt, remote control, files, history, and settings all have readable entry points.
- Mobile navigation stays clear and thumb-friendly.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- Remote control must stay separate from prompting.
- Completed on 2026-03-18 by moving the signed-in browser navigation into a clearer top-level shell, adding Files and Settings entry points, and hiding lower-level activity/session routes from the main product navigation.
