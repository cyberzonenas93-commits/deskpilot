# Task: transactional-queue-claiming

Status: done
Depends on: agent-queue-execution
Files: `deskpilot/packages/agent-sdk/*`, `deskpilot/packages/sync-engine/*`, `deskpilot/docs/*`

Goal
Strengthen queued work claiming so concurrent workers do not duplicate prompt execution.

Definition of done
- Queue claims use transactional or equivalent collision-safe semantics.
- Claim leases have explicit refresh and expiry behavior.
- Recovery keeps abandoned claims from blocking future work forever.

Verification
- `npm --prefix deskpilot/packages/sync-engine run test`
- `npm --prefix deskpilot/packages/agent-sdk run test`

Notes
- `packages/sync-engine` now exports transactional queue-claim helpers so Firestore-backed workers can re-check a queue item inside the claim step instead of relying on a stale pre-read alone.
- `packages/agent-sdk` now retries claim attempts across ordered candidates and refreshes the claim lease whenever progress is reported, which keeps abandoned work recoverable without double-running active prompts.
