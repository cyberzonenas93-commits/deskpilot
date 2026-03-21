# Task: webrtc-browser-player

Status: done
Depends on: webrtc-signaling
Files: `deskpilot/apps/web/*`, `deskpilot/packages/protocol/*`

Goal
Replace the image-first viewer path with a browser WebRTC player while keeping the current viewer shell and simple remote-control UX intact.

Definition of done
- The remote-control screen can attach a live media stream to a browser player surface.
- The existing viewer shell still supports reconnect, loading, and fallback states without widening the UI.
- The browser can keep websocket frame fallback when the WebRTC player is unavailable.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- Keep the UI unchanged apart from swapping the live media surface inside the current viewer card.
