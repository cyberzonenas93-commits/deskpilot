# Task: productization-queue

Status: done
Depends on: real-host-validation-runbook
Files: `deskpilot/docs/PHASE_PLAN.md`, `deskpilot/docs/IMPLEMENTATION_QUEUE.md`, `deskpilot/docs/tasks/*`

Goal
Create a bounded phase-16 queue for productization so landing, onboarding, settings, and desktop app UX can land without reopening the runtime core.

Definition of done
- `docs/PHASE_PLAN.md` describes the productization phase clearly.
- `docs/IMPLEMENTATION_QUEUE.md` includes the phase-16 tasks in dependency order.
- Each phase-16 task has a narrow task card with clear verification.

Verification
- `npm --prefix deskpilot run queue:validate`

Notes
- Keep this phase focused on user-facing product flows. Do not widen it into a transport, signaling, or queue rewrite.
- Completed on 2026-03-18 after adding the phase-16 plan, queue rows, and bounded task cards for web and desktop product UX.
