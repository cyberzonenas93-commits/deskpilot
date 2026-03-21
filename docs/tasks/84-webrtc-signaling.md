# Task: webrtc-signaling

Status: done
Depends on: phase12-media-transport-queue
Files: `deskpilot/services/signaling/*`, `deskpilot/packages/protocol/*`

Goal
Add a bounded WebRTC signaling path on top of the existing transport websocket so DeskPilot can exchange offers, answers, ICE candidates, and live transport-state updates without replacing the persisted session control plane.

Definition of done
- The transport websocket can relay WebRTC signaling messages between host and viewer roles for an active session.
- Transport status can reflect whether the session is on WebRTC media or websocket fallback.
- Existing websocket frame and input behavior still works when WebRTC is unavailable.

Verification
- `npm --prefix deskpilot/services/signaling run test`
- `npm --prefix deskpilot/packages/protocol run test`

Notes
- Keep the existing `/transport` websocket as the single control-plane connection for this phase.
