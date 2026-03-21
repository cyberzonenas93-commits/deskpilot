# Task: browser-live-session-history-subscriptions

Status: done
Depends on: browser-live-device-subscriptions, browser-live-prompt-feed-subscriptions
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Keep session views and history live in the browser from realtime persisted session state.

Definition of done
- Session history, session detail, and remote-session status update in realtime.
- Reconnect, completed, and failed states stay readable on mobile.
- Session surfaces remain separate from prompt composition and remote control.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add browser runtime tests for session-history and live-session subscription updates.
- `npm --prefix deskpilot/apps/web run test`

Notes
- The browser runtime now renders `/history/`, `/session/`, and `/remote-control/` from the live persisted session snapshot instead of placeholder route cards.
- Live session summary and remote-control surfaces stay separate while sharing the same realtime account/session state.
