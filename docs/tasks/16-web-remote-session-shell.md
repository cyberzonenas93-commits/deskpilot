# Task: web-remote-session-shell

Status: done
Depends on: web-devices-page, web-prompt-ui, signaling-shell
Files: `deskpilot/apps/web/*`, `deskpilot/services/signaling/*`

Goal
Create the session shell that starts and monitors a remote-help session.

Definition of done
- The web app can open a session shell tied to one account and one device.
- Session state is account-scoped and plain-English.
- The shell is separate from the device list and prompt entry screens.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for session creation, reconnect, and rejected join states.
- `npm --prefix deskpilot/apps/web run test`
