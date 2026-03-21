# Task: windows-live-session-runtime

Status: done
Depends on: signaling-session-persistence, windows-live-presence
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/services/signaling/*`

Goal
Wire the Windows host into real persisted session lifecycle and streaming state.

Definition of done
- The Windows host can start, reconnect, and stop real persisted remote sessions.
- Session lifecycle updates align with signaling writes and visible host status.
- Windows host remote-session state is ready for later deeper capture/control work.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- Add Windows host tests for start, reconnect, and stop against persisted session behavior.
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Windows streaming now runs through the persisted signaling lifecycle with a safe fallback to the legacy local path when Firebase admin runtime is intentionally absent.
- The Windows live-session runtime keeps start, reconnect, and stop aligned with persisted session state and the host presence record.
