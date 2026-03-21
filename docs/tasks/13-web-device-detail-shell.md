# Task: web-device-detail-shell

Status: done
Depends on: web-devices-page
Files: `deskpilot/apps/web/*`

Goal
Create the device detail shell that links prompting, permissions, and session actions.

Definition of done
- The page clearly belongs to one device.
- The page shows room for prompt, permissions, and session sections without implementing them all yet.
- The layout stays readable on phone-sized screens.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add route tests for valid, missing, and stale device IDs.
- `npm --prefix deskpilot/apps/web run test`
