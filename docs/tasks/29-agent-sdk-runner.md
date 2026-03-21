# Task: agent-sdk-runner

Status: done
Depends on: shared-types-core, protocol-envelope, permissions-engine-defaults
Files: `deskpilot/packages/agent-sdk/*`, `deskpilot/packages/shared-types/*`, `deskpilot/packages/protocol/*`

Goal
Create the bounded host-side task runner used by macOS and Windows agents.

Definition of done
- The SDK can accept a small unit of work and track its lifecycle.
- The runner exposes stable hooks for permissions and protocol events.
- Failures are converted into user-facing result envelopes.

Verification
- `npm --prefix deskpilot/packages/agent-sdk run build`
- Add tests for task start, completion, cancellation, and failure mapping.
