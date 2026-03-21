# Task: mac-streaming-base

Status: done
Depends on: mac-host-shell, signaling-shell
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/services/signaling/*`

Goal
Create the macOS screen-streaming foundation without full control features yet.

Definition of done
- The macOS host can announce screen readiness to the signaling service.
- Streaming setup is separated from input control.
- Failure states are visible and plain-English.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- Add smoke checks for stream start, stop, and signaling disconnect handling.
