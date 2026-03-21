# Task: firebase-device-presence-writes

Status: done
Depends on: firebase-account-sync-read-model
Files: `deskpilot/packages/sync-engine/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`

Goal
Persist host device registration, heartbeat, and online status into Firestore.

Definition of done
- Shared sync helpers can upsert owner-scoped device records in Firestore.
- Mac and Windows host registration paths can use the persisted device writer instead of local-only updates.
- Offline or permission failures surface as plain-English host states.

Verification
- `npm --prefix deskpilot/packages/sync-engine run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`
