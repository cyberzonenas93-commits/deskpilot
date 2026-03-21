# Task: ui-mobile-primitives

Status: done
Depends on: shared-types-core
Files: `deskpilot/packages/ui/*`

Goal
Create the shared mobile-first UI primitives for prompts, notices, lists, and session cards.

Definition of done
- The UI package exports simple, reusable building blocks.
- Layouts work on narrow screens first.
- Copy slots are plain-English and not debug oriented.

Verification
- `npm --prefix deskpilot/packages/ui run build`
- Add visual or snapshot checks for narrow and wide layouts.
- `npm --prefix deskpilot/packages/ui run test`
