# Task: artifact-metadata-persistence

Status: done
Depends on: agent-queue-execution
Files: `deskpilot/packages/sync-engine/*`, `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`

Goal
Persist upload and artifact metadata so owner-safe files become visible in the product.

Definition of done
- Upload and artifact metadata records are written under the planned owner-scoped account paths.
- Web and host surfaces can render available artifact state without exposing unsafe paths.
- Failure states remain visible and plain-English.

Verification
- `npm --prefix deskpilot/packages/sync-engine run test`
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- `packages/sync-engine` now treats uploads and artifacts as first-class persisted records in the account snapshot and provides an owner-scoped Firestore writer for their metadata.
- Web device detail and both host streaming shells now show safe saved-file summaries without exposing the raw owner storage path.
