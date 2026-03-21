# Task: resolution-scaling

Status: done
Depends on: adaptive-bitrate-system
Files: `deskpilot/packages/protocol/*`, `deskpilot/packages/protocol/src/node-webrtc.js`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/services/signaling/*`

Goal
Add bounded resolution scaling to the live media path so DeskPilot can lower video cost before the session falls back or stalls.

Definition of done
- Transport profiles include a real resolution scaling control for WebRTC sender parameters.
- Host runtimes apply the scaled profile and surface the effective media profile in transport state.
- Existing fallback behavior still works if media scaling is unavailable.

Verification
- `npm --prefix deskpilot/packages/protocol run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Keep this bounded to the current live media path. Do not add a second video pipeline.
- Completed on 2026-03-18 after adding sender-side `scaleResolutionDownBy` control to the shared transport profile, threading the effective resolution scale through adaptive profile changes, and keeping that scaled profile visible in host runtime state and signaling snapshots.
