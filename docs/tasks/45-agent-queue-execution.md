# Task: agent-queue-execution

Status: done
Depends on: firebase-prompt-queue-persistence, signaling-session-persistence
Files: `deskpilot/packages/agent-sdk/*`, `deskpilot/packages/sync-engine/*`, `deskpilot/packages/protocol/*`

Goal
Make the agent runner claim persisted queue work and write back progress and results.

Definition of done
- The agent runtime can read queued prompt work from Firestore.
- Progress and final results persist back to queue items and queue events.
- Failures still end in plain-English result summaries.

Verification
- `npm --prefix deskpilot/packages/agent-sdk run build`
- Add agent-sdk tests for claim, progress, completion, and failure persistence.
- `npm --prefix deskpilot/packages/agent-sdk run test`

Notes
- `packages/agent-sdk` now exposes a Firestore-backed queue executor that reads queued prompt work, claims one item at a time, persists progress events, and finalizes queue state with plain-English summaries.
- `packages/sync-engine` now provides the queue item and queue event writers that the executor uses for claim, progress, completion, and failure persistence.
