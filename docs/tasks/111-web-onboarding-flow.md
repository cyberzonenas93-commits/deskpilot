# Task: web-onboarding-flow

Status: done
Depends on: web-landing-and-auth
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`, `deskpilot/packages/sync-engine/*`

Goal
Guide a first-time user from account creation into a clear “connect your computer” and “what happens next” onboarding flow.

Definition of done
- A signed-in user with no completed onboarding sees a clear first-run guide.
- The onboarding explains prompting, remote control, and device connection in plain English.
- The onboarding progress can persist cleanly without leaking technical implementation details into the UI.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- Favor a short, calm sequence over a multi-screen maze.
- Completed on 2026-03-18 by turning the signed-in home route into a calm first-run guide driven by real account and device readiness instead of a disconnected generic summary.
