# Task: windows-streaming-base

Status: done
Depends on: windows-host-shell, signaling-shell
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/services/signaling/*`

Goal
Create the Windows screen-streaming foundation without full control features yet.

Definition of done
- The Windows host can announce screen readiness to the signaling service.
- Streaming setup is separated from later input-control work.
- Failure states are visible and plain-English.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- Add smoke checks for stream start, stop, and signaling disconnect handling.
