# Task: web-empty-states

Status: done
Depends on: web-landing-and-auth
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`

Goal
Replace product gaps and zero-data cases with reassuring first-run empty states that tell the user what to do next.

Definition of done
- The web app has clean empty states for no account, signed out, no device, device not ready, permission missing, and reconnecting states.
- Empty states stay consistent with the premium DeskPilot tone.
- Each empty state has one obvious next step.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- If an empty state feels like a warning dashboard, simplify it.
- Completed on 2026-03-18 by turning the main web empty states into clearer, calmer product guidance for no-device, device-not-ready, no-session, and no-history cases.
