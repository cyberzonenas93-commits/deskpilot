# Task: mac-remote-session-hardening

Status: done
Depends on: mac-native-session-frame-pipeline, mac-native-input-gating, mac-runtime-hardening
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/services/signaling/*`, `deskpilot/docs/*`

Goal
Improve macOS remote session stability and user-facing clarity using the new native capture and control state.

Definition of done
- The Mac runtime exposes clearer session, capture, and control status during start, reconnect, panic disconnect, and stop.
- Persisted session/runtime state stays coherent when native capture or control is unavailable.
- Tests cover the new degraded and recovery paths.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/services/signaling run test`

Notes
- The Mac live-session runtime now persists capture, control, quality, and preview state back into the signaling session record during start, reconnect, panic disconnect, and stop.
- The streaming shell now surfaces clearer session quality and control-mode copy while keeping native capture and input details secondary.
