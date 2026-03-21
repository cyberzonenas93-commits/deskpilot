# Task: firebase-runtime-config

Status: done
Depends on: runtime-docs-and-phase-queue
Files: `deskpilot/package.json`, `deskpilot/packages/sync-engine/*`, `deskpilot/services/signaling/*`

Goal
Add the shared Firebase runtime bootstrap needed for real Firestore-backed product flows.

Definition of done
- The repo has the minimal Firebase runtime dependencies required for client and service integration work.
- Shared helpers can create Firebase and Firestore clients from environment variables.
- Emulator support is explicit so local verification does not require production credentials.

Verification
- `npm --prefix deskpilot install`
- `npm --prefix deskpilot/packages/sync-engine run build`
- `npm --prefix deskpilot/services/signaling run build`
