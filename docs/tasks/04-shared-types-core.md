# Task: shared-types-core

Status: done
Depends on: foundation-monorepo-guardrails
Files: `deskpilot/packages/shared-types/*`

Goal
Create the canonical shared models for account, device, queue item, session summary, and upload state.

Definition of done
- `packages/shared-types` exports the core DeskPilot domain types.
- Web, desktop, sync, and signaling concepts use one shared vocabulary.
- No app or service duplicates the same data shape locally.

Verification
- `npm --prefix deskpilot/packages/shared-types run build`
- Add and run package-level type or fixture checks for the exported shapes.
- `npm --prefix deskpilot/packages/shared-types run test`
