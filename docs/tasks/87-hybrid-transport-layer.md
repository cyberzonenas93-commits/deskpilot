# Task: hybrid-transport-layer

Status: done
Depends on: webrtc-host-stream, webrtc-browser-player
Files: `deskpilot/services/signaling/*`, `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/protocol/*`

Goal
Prefer WebRTC media when it is healthy, but fall back cleanly to the existing websocket frame transport when the media path is missing or unstable.

Definition of done
- Host and browser can agree on a preferred transport and fall back cleanly without breaking the session.
- Session state and transport status stay readable when the live path switches between WebRTC and websocket.
- The fallback path remains safe and visible instead of silently failing.

Verification
- `npm --prefix deskpilot/services/signaling run test`
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Prefer one clear fallback rule over clever network heuristics in this phase.
