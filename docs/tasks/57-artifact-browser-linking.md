# Task: artifact-browser-linking

Status: done
Depends on: browser-live-session-history-subscriptions, binary-upload-flow, binary-download-flow
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Make saved files feel native inside the browser product flow.

Definition of done
- Device, session, and feed views can show linked artifact entries from persisted metadata.
- Artifact rows explain what the file is and what the user can do next.
- File actions stay secondary to the main plain-English session and prompt summaries.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for artifact linking across device, session, and feed views.
- `npm --prefix deskpilot/apps/web run test`

Notes
- The browser feed now shows recent saved files as a secondary section, keeping plain-English prompt and session updates first while still letting owners open the real artifact.
- The live session screen now keeps linked session files attached to the current session summary, and all artifact actions reuse the `uploadId` download path instead of exposing raw Storage paths.
