# Task: phase15-real-world-validation-queue

Status: done
Depends on: network-condition-testing
Files: `deskpilot/docs/PHASE_PLAN.md`, `deskpilot/docs/IMPLEMENTATION_QUEUE.md`, `deskpilot/docs/tasks/*`

Goal
Create a bounded Phase 15 queue for real-world deployment and validation so TURN deployment, relay checks, field baselines, and reconnect hardening can land without widening the transport architecture.

Definition of done
- `docs/PHASE_PLAN.md` describes the new phase clearly.
- `docs/IMPLEMENTATION_QUEUE.md` includes bounded phase-15 tasks in dependency order.
- Each phase-15 task has a narrow task card with clear verification.

Verification
- `npm --prefix deskpilot run queue:validate`

Notes
- Completed on 2026-03-18 after adding the Phase 15 plan plus bounded tasks for TURN deployment, relay validation, network impairment checks, baseline capture, reconnect hardening, and the real-host validation runbook.
