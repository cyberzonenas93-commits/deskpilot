# Task: phase10-native-runtime-queue

Status: done
Depends on: realtime-smoke-checks
Files: `deskpilot/docs/PHASE_PLAN.md`, `deskpilot/docs/IMPLEMENTATION_QUEUE.md`, `deskpilot/docs/tasks/*`

Goal
Create the bounded phase-10 queue for native remote runtime work before any deeper host changes land.

Definition of done
- Phase 10 is documented in `docs/PHASE_PLAN.md`.
- Queue entries `64` through `75` exist with narrow ownership and dependency order.
- Each new task card has a bounded goal, definition of done, and verification steps.

Verification
- `npm --prefix deskpilot run queue:validate`
- `npm --prefix deskpilot run queue:next`

Notes
- Phase 10 now exists in the queue as tasks `64` through `75`, with separate macOS, Windows, browser, shared-session, and smoke lanes.
- The phase plan now documents the native-runtime hardening outcome before deeper host changes land.
