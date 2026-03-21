# Task: runtime-docs-and-phase-queue

Status: done
Depends on: release-smoke-checks
Files: `deskpilot/docs/*`, `deskpilot/scripts/*`

Goal
Refresh the execution docs for the real product phase and extend the bounded queue beyond the finished scaffold tasks.

Definition of done
- Missing runtime docs for architecture, sync, and agent behavior exist and match the current codebase.
- The phase plan includes real implementation phases after the scaffold phases.
- The queue includes new bounded real-product tasks, and the queue validation script accepts the extended queue.

Verification
- `node deskpilot/scripts/check-memory.mjs`
- `node deskpilot/scripts/validate-queue.mjs`
- `npm --prefix deskpilot run queue:next`
