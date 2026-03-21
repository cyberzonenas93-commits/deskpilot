# Task: mac-native-capture-capability

Status: done
Depends on: phase10-native-runtime-queue
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/docs/*`

Goal
Detect and report practical native macOS capture capability and tie that state to the current DeskPilot stream runtime.

Definition of done
- The Mac host can report whether native capture is ready, blocked by permission, or unavailable on this runtime.
- Capture capability stays plain-English and appears in the Mac streaming/runtime surface.
- Tests cover ready, blocked, and unavailable capability states.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- `npm --prefix deskpilot/apps/desktop-mac run test`

Notes
- The Mac host now reports native capture as `ready`, `blocked`, or `unavailable` using a bounded `screencapture` capability probe plus the existing DeskPilot permission model.
- The Mac streaming shell now surfaces that native capture state directly in the host session view so capture readiness is visible before the deeper frame pipeline lands.
