# Task: firebase-prompt-queue-persistence

Status: done
Depends on: firebase-runtime-config
Files: `deskpilot/packages/sync-engine/*`, `deskpilot/packages/protocol/*`

Goal
Persist prompt submissions and queue records into Firestore.

Definition of done
- The product can create queue items and queued device commands from prompt requests.
- Queue records carry user-facing summary fields plus machine-readable status fields.
- Prompt writes stay owner-scoped and ready for later agent claiming.
- Queue-event fan-out stays deferred to the later service/agent task because client Firestore rules intentionally block those writes.

Verification
- `npm --prefix deskpilot/packages/sync-engine run build`
- Add tests for queue-item creation and queued command writes.
- `npm --prefix deskpilot/packages/sync-engine run test`
