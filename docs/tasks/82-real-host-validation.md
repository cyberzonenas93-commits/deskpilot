# Task: real-host-validation

Status: done
Depends on: session-performance-tuning, quality-mode-switching
Files: `deskpilot/docs/*`, `deskpilot/scripts/*`, `deskpilot/apps/*`, `deskpilot/services/*`

Goal
Expand smoke and validation coverage for the realtime transport loop and document what still needs manual verification on real macOS and Windows hosts.

Definition of done
- Smoke coverage exercises the live frame transport, browser viewer, input loop, reconnect handling, and quality switching as much as practical in-repo.
- The docs explain what the automated transport smoke proves and what still needs a real host validation pass.
- The release smoke suite includes the new transport/runtime coverage.

Verification
- `npm --prefix deskpilot run smoke:transport`
- `npm --prefix deskpilot run smoke:release`
- Add or update transport-specific smoke commands introduced by this task.

Notes
- Manual host validation should stay explicit and honest if native platform behavior cannot be fully exercised in CI-style smoke runs.
