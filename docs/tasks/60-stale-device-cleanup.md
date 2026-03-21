# Task: stale-device-cleanup

Status: done
Depends on: windows-live-presence, mac-host-live-presence
Files: `deskpilot/packages/sync-engine/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/docs/*`

Goal
Close or downgrade stale device presence records safely when hosts stop checking in.

Definition of done
- Device cleanup can mark stale presence without hiding still-live hosts.
- Host-visible status stays aligned with the persisted device record.
- Cleanup behavior is documented and test-covered.

Verification
- `npm --prefix deskpilot/packages/sync-engine run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- `packages/sync-engine` now downgrades stale device presence records from old heartbeats into `needs_attention` without hiding fresh hosts.
- Both desktop presence runtimes can now adopt a cleaned persisted device state so host-visible messaging stays aligned with the downgraded device record.
