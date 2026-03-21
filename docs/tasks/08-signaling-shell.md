# Task: signaling-shell

Status: done
Depends on: protocol-envelope, sync-engine, firestore-rules
Files: `deskpilot/services/signaling/*`, `deskpilot/packages/protocol/*`, `deskpilot/packages/sync-engine/*`

Goal
Create the signaling service shell with health checks and typed session entry points.

Definition of done
- `services/signaling` has a startable shell.
- The service exposes a health endpoint and typed join hooks.
- Session entry points are account-scoped, not global.

Verification
- `npm --prefix deskpilot/services/signaling run build`
- Add a smoke check for the service health endpoint and a rejected unauthenticated join.
- `npm --prefix deskpilot/services/signaling run test`
