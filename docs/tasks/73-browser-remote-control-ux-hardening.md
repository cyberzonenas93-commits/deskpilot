# Task: browser-remote-control-ux-hardening

Status: done
Depends on: mac-remote-session-hardening, windows-remote-session-hardening
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`, `deskpilot/docs/*`

Goal
Make the remote-control browser surface clearer about capture, control, quality, and degraded runtime state without adding a noisy debug panel.

Definition of done
- The browser remote-control screen shows clearer control, quality, and capability status.
- View-only versus control-active state is readable without exposing raw logs.
- Tests cover the new remote-control state copy and degraded session surfaces.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- The browser remote-control screen now explains control mode, live-view state, and session quality without exposing raw logs or storage paths.
- View-only, permission-blocked, keyboard-only, and reconnecting sessions now keep clear plain-English copy on both the live browser runtime route and the shared web render path.
