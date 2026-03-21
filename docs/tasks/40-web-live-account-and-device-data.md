# Task: web-live-account-and-device-data

Status: done
Depends on: firebase-account-sync-read-model
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Swap the web account, devices, and device-detail flows from local snapshot inputs to real synced account data.

Definition of done
- The web app can load the account home and device pages from Firestore-backed sync data.
- Device detail uses real persisted device state and handles empty, stale, and failed reads cleanly.
- User-facing copy stays plain-English and mobile-first.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for live account loading, empty states, and sync failures.
- `npm --prefix deskpilot/apps/web run test`
