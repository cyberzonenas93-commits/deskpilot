# Task: mac-native-session-frame-pipeline

Status: done
Depends on: mac-native-capture-capability
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/docs/*`

Goal
Add the smallest practical macOS frame pipeline so a live session can produce real frame metadata and tie stream state to capture output.

Definition of done
- The Mac runtime can start and stop a bounded frame pipeline for a live session.
- The pipeline can report frame success, failure, and last-frame summary in plain-English.
- Tests cover successful frame production and capture failure handling.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- `npm --prefix deskpilot/apps/desktop-mac run test`

Notes
- The Mac host now has a bounded frame pipeline that can capture a real screenshot frame through `screencapture` when the runtime allows it.
- The Mac live-session runtime now attaches frame state so the host stream shell can show whether the latest live frame is ready, stopped, or needs another try.
