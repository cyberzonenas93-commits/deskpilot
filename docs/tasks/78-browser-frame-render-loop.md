# Task: browser-frame-render-loop

Status: done
Depends on: frame-transport-layer
Files: `deskpilot/apps/web/*`

Goal
Render continuous live session frames inside the browser remote-control screen without turning the UI into a debug surface.

Definition of done
- The browser remote-control screen can subscribe to the live frame transport for an active session.
- Incoming frames render continuously with a dedicated viewer surface and simple loading or reconnect states.
- Viewer resizing stays practical for mobile and desktop layouts.
- Transport details stay secondary to plain-English control and quality messaging.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- Keep the initial viewer simple: one strong live view, one clear status band, and lightweight control affordances.
