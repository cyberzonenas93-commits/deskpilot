# Task: windows-remote-session-hardening

Status: done
Depends on: windows-native-session-frame-pipeline, windows-native-input-gating, windows-runtime-hardening
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/services/signaling/*`, `deskpilot/docs/*`

Goal
Improve Windows remote session stability and user-facing clarity using the new native capture and control state.

Definition of done
- The Windows runtime exposes clearer session, capture, and control status during start, reconnect, panic disconnect, and stop.
- Persisted session/runtime state stays coherent when native capture or control is unavailable.
- Tests cover the new degraded and recovery paths.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- `npm --prefix deskpilot/apps/desktop-windows run test`
- `npm --prefix deskpilot/services/signaling run test`

Notes
- The Windows live-session runtime now persists capture, control, quality, and preview state back into the signaling session record during start, reconnect, panic disconnect, and stop.
- The Windows streaming shell now surfaces session quality, control mode, and clearer input-state copy while keeping native capability details secondary.
