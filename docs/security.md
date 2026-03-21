# DeskPilot Security

## Core Rules
- Every account path is owner-scoped in v1: `accountId == auth.uid`.
- Firestore rules allow owners to read only their own `/users/{uid}` and `/accounts/{accountId}` data.
- Session lifecycle, audit events, and security state stay service-owned where client writes are intentionally denied.
- Queue items and queue events are owner-scoped append/update paths so the live agent loop can claim work, refresh leases, and persist plain-English progress without silent permission failures.

## Queue And Session Safety
- Queue items always carry `status`, `summary`, and failure fields so hidden background failures do not exist.
- Agent queue claiming is lease-aware. Active leases are respected, and expired leases can be reclaimed for recovery.
- The signaling service can close stale live sessions into a visible failed state instead of leaving them in a silent reconnect loop.

## File Safety
- Upload and artifact metadata stays owner-scoped in Firestore.
- Storage paths must stay under `/accounts/{accountId}/uploads/...` or `/accounts/{accountId}/artifacts/...`.
- The UI shows safe display names and summaries instead of raw storage paths.

## Permissions Model
- Full permissions are on by default for the owner.
- Missing permissions are surfaced in plain-English on both web and desktop shells.
- Remote control remains separate from prompt/history surfaces so sensitive live access stays explicit.
