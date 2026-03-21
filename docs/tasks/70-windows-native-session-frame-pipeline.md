# Task: windows-native-session-frame-pipeline

Status: done
Depends on: windows-native-capture-capability
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/docs/*`

Goal
Add the smallest practical Windows frame pipeline so a live session can produce real frame metadata and tie stream state to capture output.

Definition of done
- The Windows runtime can start and stop a bounded frame pipeline for a live session.
- The pipeline can report frame success, failure, and last-frame summary in plain-English.
- Tests cover successful frame production and capture failure handling.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- The Windows live-session runtime now accepts a bounded frame pipeline and carries the latest frame summary through start, reconnect, recovery, and stop.
- The Windows streaming shell now shows a plain-English latest-frame row instead of treating capture as an invisible background detail.
