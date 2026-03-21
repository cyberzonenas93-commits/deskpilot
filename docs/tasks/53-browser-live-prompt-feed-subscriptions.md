# Task: browser-live-prompt-feed-subscriptions

Status: done
Depends on: browser-auth-live-runtime
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Keep prompt state and the plain-English feed live in the browser.

Definition of done
- Prompt submission uses the live browser runtime and persisted queue path.
- Queue progress and feed updates refresh in realtime without a static rerender pass.
- Summaries stay plain-English first, with secondary detail behind disclosures.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add browser runtime tests for live prompt and feed updates.
- `npm --prefix deskpilot/apps/web run test`

Notes
- The browser runtime now keeps a simple live prompt composer with device selection, reply mode selection, and persisted queue submission.
- The `/feed/` route now renders plain-English queue and session updates from the same live account snapshot that drives the rest of the browser shell.
