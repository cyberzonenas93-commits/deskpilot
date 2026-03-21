# Task: firestore-rules

Status: done
Depends on: foundation-monorepo-guardrails
Files: `firestore.rules`, `deskpilot/docs/FIREBASE_SCHEMA.md`

Goal
Write strict Firestore rules for the queue-driven account schema.

Definition of done
- The schema document names the Firestore ownership model.
- Rules separate owner-readable data from service-owned operational writes.
- Queue items, devices, commands, sessions, audit data, and security state have explicit access rules.

Verification
- `firebase emulators:exec --only firestore "echo firestore-rules-ok"`
- Review `firestore.rules` and confirm audit and security docs are not client-writable.
- Confirm queue item creation is owner-scoped and limited to queued creation or cancellation paths.
