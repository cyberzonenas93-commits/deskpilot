# Task: web-live-prompt-and-feed

Status: done
Depends on: firebase-prompt-queue-persistence, web-live-account-and-device-data
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Use real queue state for prompt submission, plain-English progress, and reply/feed updates.

Definition of done
- Prompt submission creates persisted queue work instead of local-only envelopes.
- The feed shows persisted queue progress and result summaries in plain-English.
- Raw details stay behind expandable controls or structured details fields.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for prompt submission, queue progress rendering, and result summaries.
- `npm --prefix deskpilot/apps/web run test`
