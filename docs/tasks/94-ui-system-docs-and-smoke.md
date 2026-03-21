# Task: ui-system-docs-and-smoke

Status: done
Depends on: live-web-screen-reskin
Files: `deskpilot/docs/*`, `deskpilot/packages/ui/*`, `deskpilot/apps/web/*`, `deskpilot/scripts/*`

Goal
Document the new DeskPilot UI system, record the brand constraints, and keep the shared UI plus web verification current.

Definition of done
- A concise UI system doc explains the visual tokens, spacing, components, and screen rules.
- Memory and build log reflect the new DeskPilot brand system.
- Focused UI verification still passes after the reskin.

Verification
- `npm --prefix deskpilot/packages/ui run test`
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot run queue:validate`

Notes
- Keep the docs practical. Describe the shipped system, not a future redesign.
