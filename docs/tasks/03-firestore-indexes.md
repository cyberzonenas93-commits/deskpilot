# Task: firestore-indexes

Status: done
Depends on: firestore-rules
Files: `firestore.indexes.json`, `deskpilot/docs/FIREBASE_SCHEMA.md`

Goal
Predeclare the composite indexes that the queue, session, and audit views will need.

Definition of done
- The schema document lists the planned query surfaces.
- `firestore.indexes.json` covers devices, queue items, sessions, commands, and audit lookups.
- The index plan is aligned with the owner-only account schema.

Verification
- Compare the query plan in `deskpilot/docs/FIREBASE_SCHEMA.md` with `firestore.indexes.json`.
- Confirm every queue or session list in the plan has a matching composite index.
- Confirm no index still references the old `agentTasks` collection.
- `firebase emulators:exec --only firestore "echo firestore-indexes-ok"`
