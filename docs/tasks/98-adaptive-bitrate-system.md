# Task: adaptive-bitrate-system

Status: done
Depends on: ice-candidate-handling
Files: `deskpilot/packages/protocol/*`, `deskpilot/packages/protocol/src/node-webrtc.js`, `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/services/signaling/*`

Goal
Add a bounded adaptive transport profile so WebRTC sessions can react to weak or healthy network conditions without changing the browser UI model.

Definition of done
- Transport profiles can adapt bitrate and frame cadence from live network measurements.
- Host runtimes apply the adapted sender settings during active WebRTC sessions.
- Browser and signaling state can observe the effective profile.

Verification
- `npm --prefix deskpilot/packages/protocol run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`
- `npm --prefix deskpilot/services/signaling run test`

Notes
- Keep the existing low, balanced, and high user modes as the intent surface. Adaptation should stay underneath them.
- Completed on 2026-03-18 after adding shared adaptive transport profiles in `packages/protocol`, host-side WebRTC stats sampling in the Mac and Windows runtimes, and effective-profile propagation through signaling.
