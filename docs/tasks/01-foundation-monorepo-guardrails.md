# Task: foundation-monorepo-guardrails

Status: done
Depends on: none
Files: `deskpilot/AGENTS.md`, `deskpilot/package.json`, `deskpilot/docs/*`, `deskpilot/scripts/*`

Goal
Create the monorepo guardrails that force memory-first, bounded-task execution.

Definition of done
- The root workspace manifest exists.
- Queue and memory validation scripts exist.
- `AGENTS.md` enforces bounded execution and memory updates.

Verification
- `node deskpilot/scripts/check-memory.mjs`
- `node deskpilot/scripts/validate-queue.mjs`
- `node deskpilot/scripts/select-next-task.mjs`
