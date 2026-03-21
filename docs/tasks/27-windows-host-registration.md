# Task: windows-host-registration

Status: done
Depends on: windows-host-shell, sync-engine, firestore-rules
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/sync-engine/*`

Goal
Register the Windows host into the signed-in account device list.

Definition of done
- The app can create or refresh its device record.
- Registration is account-scoped and resilient to reconnects.
- Friendly copy explains success, retry, and duplicate-device states.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- Add tests for first registration, re-registration, and offline retry.
