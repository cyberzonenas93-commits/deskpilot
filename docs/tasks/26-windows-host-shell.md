# Task: windows-host-shell

Status: done
Depends on: shared-types-core, protocol-envelope
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/shared-types/*`, `deskpilot/packages/protocol/*`

Goal
Create the Windows host shell with a simple signed-in host frame.

Definition of done
- The Windows app boots into a host shell with clear account and device context.
- The shell is ready for registration and streaming tasks.
- Status copy stays simple and plain-English.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- Add boot-shell tests or smoke checks for first launch and signed-in launch.
