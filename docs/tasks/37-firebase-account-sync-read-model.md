# Task: firebase-account-sync-read-model

Status: done
Depends on: firebase-runtime-config
Files: `deskpilot/packages/sync-engine/*`

Goal
Give the sync engine a real Firestore-backed account snapshot read path.

Definition of done
- The sync engine can load account, device, queue, and session state from Firestore.
- The Firestore read model maps persisted records into the existing snapshot shape.
- Real sync failures still map into plain-English results.

Verification
- `npm --prefix deskpilot/packages/sync-engine run build`
- Add sync-engine tests for Firestore snapshot loading and failure mapping.
- `npm --prefix deskpilot/packages/sync-engine run test`
