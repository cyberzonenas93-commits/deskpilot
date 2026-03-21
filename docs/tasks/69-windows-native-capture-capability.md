# Task: windows-native-capture-capability

Status: done
Depends on: phase10-native-runtime-queue
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/docs/*`

Goal
Detect and report practical native Windows capture capability and tie that state to the current DeskPilot stream runtime.

Definition of done
- The Windows host can report whether native capture is ready, blocked, or unavailable on this runtime.
- Capture capability stays plain-English and appears in the Windows streaming/runtime surface.
- Tests cover ready, blocked, and unavailable capability states.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- The Windows streaming runtime now carries a bounded native capture capability object with ready, blocked, and unavailable states.
- The Windows streaming shell now surfaces native capture status in plain English instead of implying all hosts are equally ready.
