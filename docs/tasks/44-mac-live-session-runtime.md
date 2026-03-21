# Task: mac-live-session-runtime

Status: done
Depends on: signaling-session-persistence, mac-host-live-presence
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/services/signaling/*`

Goal
Wire the macOS host into real persisted session lifecycle and control state.

Definition of done
- The mac host can start, reconnect, and stop real persisted remote sessions.
- Session lifecycle updates align with signaling writes and visible host status.
- Input and capture readiness surface through real session state instead of local-only placeholders.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- Add mac host tests for start, reconnect, and stop against persisted session behavior.
- `npm --prefix deskpilot/apps/desktop-mac run test`

Notes
- `apps/desktop-mac` now drives screen start, reconnect, and stop through the persisted signaling helpers by default, with a local fallback only when the Firebase admin runtime is missing entirely.
- The mac stream shell now reflects persisted session transitions plus host presence state, and `createMacLiveSessionRuntime` keeps start, reconnect, and stop coherent for later host wiring.
