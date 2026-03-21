# Task: webrtc-host-stream

Status: done
Depends on: webrtc-signaling
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/protocol/*`

Goal
Teach both host runtimes to publish a real WebRTC media track from the existing capture loop while preserving the current websocket frame fallback.

Definition of done
- Mac and Windows transport runtimes can create a WebRTC peer connection and publish a live video track for an active session.
- Existing frame capture logic is reused instead of replaced outright.
- Hosts can keep websocket frame fallback available when the WebRTC path is unavailable or not connected yet.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Keep the first version practical: one video track and one bounded control channel is enough.
