# Task: mac-host-registration

Status: done
Depends on: mac-host-shell, sync-engine, firestore-rules
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/packages/sync-engine/*`

Goal
Register the macOS host into the signed-in account device list.

Definition of done
- The app can create or refresh its device record.
- Registration is account-scoped and does not leak across users.
- Friendly copy explains success, retry, and conflict states.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- Add tests for first registration, re-registration, and offline retry.
