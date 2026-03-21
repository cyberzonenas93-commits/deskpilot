# Task: native-runtime-smoke-checks

Status: done
Depends on: session-quality-and-reconnect-hardening
Files: `deskpilot/docs/*`, `deskpilot/scripts/*`, `deskpilot/apps/*`, `deskpilot/services/*`

Goal
Expand smoke coverage for the new native runtime and remote-control quality states without widening into platform-specific end-to-end automation.

Definition of done
- Smoke coverage exercises native runtime capability reporting, frame-pipeline state, input gating, and reconnect-quality state as much as practical.
- The docs explain what the native-runtime smoke covers and what still needs manual host validation.
- The release smoke suite includes the new native-runtime coverage.

Verification
- `npm --prefix deskpilot run smoke:release`
- Add or update native-runtime smoke commands introduced by this task.

Notes
- The repo now exposes `npm --prefix deskpilot run smoke:native-runtime` for bounded native-runtime coverage without requiring emulator startup.
- `smoke:release` now includes both the new native-runtime smoke pass and the existing emulator-backed realtime product loop.
