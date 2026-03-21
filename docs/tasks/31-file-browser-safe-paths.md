# Task: file-browser-safe-paths

Status: done
Depends on: mac-host-registration, windows-host-registration, permissions-engine-defaults
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/permissions-engine/*`

Goal
Define the safe-path file browsing contract for host-side file access.

Definition of done
- Both desktop apps enforce a bounded allowlist for browsable paths.
- The permission engine can explain why a path is allowed or blocked.
- The feature does not expose arbitrary filesystem traversal.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- `npm --prefix deskpilot/apps/desktop-windows run build`
- Add tests for allowed paths, blocked paths, and traversal attempts.
