# Task: web-live-session-history

Status: done
Depends on: signaling-session-persistence, web-live-account-and-device-data
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Render session history and remote-session shells from persisted session data.

Definition of done
- The web history view reads real session records from Firestore-backed sync state.
- Remote session and remote control surfaces consume persisted session lifecycle data.
- Empty, reconnecting, failed, and completed states stay readable on small screens.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for live session history and reconnect states.
- `npm --prefix deskpilot/apps/web run test`

Notes
- Web remote-session, remote-control, and session-history views now load persisted Firestore-backed session records through the shared sync snapshot.
- Reconnecting and terminal session states now stay plain-English while still reflecting persisted session updates and safe saved-file summaries.
