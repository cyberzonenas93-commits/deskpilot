# Task: web-devices-page

Status: done
Depends on: web-auth-shell, shared-types-core, sync-engine
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Create the device list view that reads from the shared sync engine.

Definition of done
- Devices load from the account-scoped sync API.
- Device rows show simple status, platform, and last activity.
- Missing data surfaces as friendly copy, not raw sync logs.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add page tests for online, offline, and empty device lists.
- `npm --prefix deskpilot/apps/web run test`
