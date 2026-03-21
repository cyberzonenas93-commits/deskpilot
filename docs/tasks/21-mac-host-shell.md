# Task: mac-host-shell

Status: done
Depends on: shared-types-core, protocol-envelope
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/packages/shared-types/*`, `deskpilot/packages/protocol/*`

Goal
Create the macOS host shell with a simple signed-in host frame.

Definition of done
- The macOS app boots into a host shell with clear account and device context.
- The shell is ready to plug into registration, permissions, and streaming work.
- Status copy is plain-English and not terminal-like.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- Add boot-shell tests or smoke checks for first launch and signed-in launch.
