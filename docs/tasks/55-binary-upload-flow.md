# Task: binary-upload-flow

Status: done
Depends on: browser-auth-live-runtime, artifact-metadata-persistence
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`, `deskpilot/docs/*`

Goal
Add real owner-safe binary uploads on top of the existing artifact metadata model.

Definition of done
- The browser can upload a real file to the owner-scoped Storage path.
- Upload metadata persists and stays linked to account, device, session, or queue state when available.
- Upload failures stay visible and plain-English.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for upload path building and upload metadata persistence wiring.
- `npm --prefix deskpilot/apps/web run test`

Notes
- `packages/sync-engine` now exports a Storage client bootstrap helper and an owner-safe upload-plan builder for the browser runtime.
- The browser `/devices/` route now supports real binary uploads into `accounts/{accountId}/uploads/{deviceId}/...` and persists matching upload metadata back into Firestore.
