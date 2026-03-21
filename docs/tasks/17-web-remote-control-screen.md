# Task: web-remote-control-screen

Status: done
Depends on: web-remote-session-shell
Files: `deskpilot/apps/web/*`

Goal
Create the separate remote-control screen so control never shares the prompt surface.

Definition of done
- Remote control has its own route and screen.
- The permissions notice stays visible on that screen.
- The screen can render live session state without collapsing into logs.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add route and rendering tests that confirm remote control is isolated from the prompt UI.
- `npm --prefix deskpilot/apps/web run test`
