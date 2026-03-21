# Task: web-session-history

Status: done
Depends on: web-remote-session-shell
Files: `deskpilot/apps/web/*`, `deskpilot/packages/shared-types/*`

Goal
Create the session history view for past and active help sessions.

Definition of done
- Session history reads as a simple timeline or list.
- Each row shows plain-English status, time, and next action.
- The page works on small screens without hidden controls.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for empty, active, completed, and failed session history states.
