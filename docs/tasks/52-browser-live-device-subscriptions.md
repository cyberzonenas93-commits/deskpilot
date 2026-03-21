# Task: browser-live-device-subscriptions

Status: done
Depends on: browser-auth-live-runtime
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`

Goal
Keep the browser app live with realtime account and device updates.

Definition of done
- Signed-in browser sessions subscribe to account and device changes in realtime.
- Device state updates appear in-browser without full page reloads.
- Loading, empty, and retry states stay plain-English and calm.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add browser runtime tests for realtime device subscription updates.
- `npm --prefix deskpilot/apps/web run test`

Notes
- `createFirestoreAccountSync` now supports listener subscriptions, so browser and future runtime surfaces can stay on the same snapshot model instead of inventing a separate realtime layer.
- The browser app now keeps one live account sync open after sign-in and renders the `/devices/` route from realtime account/device snapshots.
