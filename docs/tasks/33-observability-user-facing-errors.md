# Task: observability-user-facing-errors

Status: done
Depends on: sync-engine, signaling-shell, web-auth-shell
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`, `deskpilot/services/signaling/*`

Goal
Create the shared error-handling path that turns low-level failures into plain-English guidance.

Definition of done
- Sync, signaling, and auth failures map to user-facing titles, messages, and next steps.
- Raw Firebase or transport errors are not shown directly in the UI.
- Error handling is consistent across retries, offline states, and permission failures.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for connection loss, permission denied, missing index, and retryable failures.
