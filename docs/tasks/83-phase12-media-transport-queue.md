# Task: phase12-media-transport-queue

Status: done
Depends on: real-host-validation
Files: `deskpilot/docs/PHASE_PLAN.md`, `deskpilot/docs/IMPLEMENTATION_QUEUE.md`, `deskpilot/docs/tasks/*`

Goal
Create a bounded Phase 12 queue for WebRTC media transport, hybrid fallback, lower-latency control, and validation without reopening earlier runtime phases.

Definition of done
- Phase 12 is documented in `docs/PHASE_PLAN.md`.
- `docs/IMPLEMENTATION_QUEUE.md` includes bounded tasks for WebRTC signaling, host media, browser playback, hybrid fallback, latency tuning, and validation.
- Each new task card has a narrow file set, a clear definition of done, and explicit verification.

Verification
- `npm --prefix deskpilot run queue:validate`
- `npm --prefix deskpilot run queue:next`

Notes
- Keep the new phase focused on replacing the media path, not rewriting the whole session model.
