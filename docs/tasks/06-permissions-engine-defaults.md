# Task: permissions-engine-defaults

Status: done
Depends on: shared-types-core
Files: `deskpilot/packages/permissions-engine/*`, `deskpilot/packages/shared-types/*`

Goal
Create the default-on permissions policy and visible notice contract.

Definition of done
- The permissions engine returns full-access defaults unless the platform blocks them.
- Every result includes user-facing notice copy.
- The engine never returns a raw technical failure as the only output.

Verification
- `npm --prefix deskpilot/packages/permissions-engine run build`
- Add rule checks that cover allowed, degraded, and blocked capability states.
- `npm --prefix deskpilot/packages/permissions-engine run test`
