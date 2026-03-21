# Task: sync-engine

Status: done
Depends on: shared-types-core, protocol-envelope, permissions-engine-defaults
Files: `deskpilot/packages/sync-engine/*`, `deskpilot/packages/shared-types/*`, `deskpilot/packages/protocol/*`

Goal
Build the account-scoped sync shell for devices, queue items, sessions, and retries.

Definition of done
- The sync engine exposes a bounded API for listing and updating account data.
- Local cache and remote reconciliation boundaries are explicit.
- Sync status is plain-English and safe to surface in UI.

Verification
- `npm --prefix deskpilot/packages/sync-engine run build`
- Add tests for initial sync, retry, and stale-state reconciliation.
- `npm --prefix deskpilot/packages/sync-engine run test`
