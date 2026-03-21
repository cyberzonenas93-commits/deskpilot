# Task: frame-transport-layer

Status: done
Depends on: phase11-realtime-transport-queue
Files: `deskpilot/services/signaling/*`, `deskpilot/packages/protocol/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`

Goal
Add a bounded realtime transport lane so hosts can publish continuous remote-session frames and transport session state without rewriting the existing signaling and persistence model.

Definition of done
- Signaling exposes a realtime transport path for a host and a viewer to join the same session safely.
- The shared protocol documents transport messages for frames, control, and transport health.
- Mac and Windows runtimes can attach to the transport layer and publish continuous frame updates for an active session.
- Persisted session state reflects transport readiness and failure clearly.

Verification
- `npm --prefix deskpilot/services/signaling run build`
- `npm --prefix deskpilot/services/signaling run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Prefer WebRTC as the target transport shape, but ship a working low-latency fallback in this repo if that is the bounded path.
- Keep Firestore as the control plane and avoid moving session ownership out of the current persisted model.
- The first landed transport path is WebSocket-based, with session persistence still acting as the control plane and a later WebRTC upgrade left open.
- `services/signaling` now accepts realtime `/transport` connections, and both desktop runtimes can publish continuous frames into that session lane.
