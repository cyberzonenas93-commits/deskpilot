# Task: phase11-realtime-transport-queue

Status: done
Depends on: native-runtime-smoke-checks
Files: `deskpilot/docs/PHASE_PLAN.md`, `deskpilot/docs/IMPLEMENTATION_QUEUE.md`, `deskpilot/docs/tasks/*`

Goal
Create the bounded phase-11 queue for realtime transport and remote desktop performance before transport code lands.

Definition of done
- Phase 11 is documented in `docs/PHASE_PLAN.md`.
- Queue entries `76` through `82` exist with narrow ownership and dependency order.
- Each new task card has a bounded goal, definition of done, and verification steps.

Verification
- `npm --prefix deskpilot run queue:validate`
- `npm --prefix deskpilot run queue:next`

Notes
- Phase 11 should prefer a practical low-latency transport over a broad architecture rewrite.
- The transport slice should prefer WebRTC in design but land a working WebSocket fallback if that is the smallest reliable path in this repo.
- Queue entries `76` through `82` now exist, and the next active task is `77 frame-transport-layer`.
