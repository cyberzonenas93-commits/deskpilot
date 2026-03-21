# Task: web-prompt-ui

Status: done
Depends on: ui-mobile-primitives, protocol-envelope
Files: `deskpilot/apps/web/*`, `deskpilot/packages/ui/*`, `deskpilot/packages/protocol/*`

Goal
Create the primary mobile-first prompt composer and response view.

Definition of done
- A user can compose and review a prompt from a phone-sized layout.
- Prompt actions and responses use protocol-backed shapes.
- The UI emphasizes a single main action without developer wording.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add prompt-flow tests for compose, submit, loading, and result states.
- `npm --prefix deskpilot/apps/web run test`
