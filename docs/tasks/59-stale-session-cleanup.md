# Task: stale-session-cleanup

Status: done
Depends on: signaling-session-persistence, transactional-queue-claiming
Files: `deskpilot/services/signaling/*`, `deskpilot/packages/sync-engine/*`, `deskpilot/docs/*`

Goal
Close abandoned or stale session state safely and predictably.

Definition of done
- Stale live sessions can be swept explicitly without deleting good active sessions.
- Reconnecting and abandoned states move to a clear terminal outcome when cleanup runs.
- Cleanup behavior is documented and test-covered.

Verification
- `npm --prefix deskpilot/services/signaling run build`
- `npm --prefix deskpilot/services/signaling run test`
- `npm --prefix deskpilot/packages/sync-engine run test`

Notes
- `services/signaling` now sweeps persisted sessions by account even after a restart, merges persisted and warm in-memory session records, and closes reconnecting stale sessions with clearer terminal copy.
- `packages/sync-engine` now sweeps stale queue claims safely, re-queuing stale `claimed` work while failing closed stale `in_progress` work so half-finished prompts are not silently double-run.
