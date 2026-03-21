# Task: release-smoke-checks

Status: done
Depends on: web-remote-control-screen, web-session-sync, mac-input-control, windows-streaming-base, agent-codex-adapter, storage-owner-paths, observability-user-facing-errors
Files: `deskpilot/docs/*`, `deskpilot/scripts/*`, `deskpilot/apps/*`, `deskpilot/packages/*`, `deskpilot/services/*`

Goal
Add the final smoke checks that prove the queue-built system works as one product.

Definition of done
- There is a repeatable smoke path for web, macOS, Windows, signaling, and sync.
- Smoke checks cover account sync, separate-screen remote control, and owner-only storage behavior.
- The release checklist confirms no raw Firebase or permission failures leak into the UI.

Verification
- Run the full smoke suite introduced by this task.
- Confirm the build log, memory doc, and queue are updated with any remaining blockers.
