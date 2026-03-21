# Task: host-validation-tools

Status: done
Depends on: input-latency-optimization
Files: `deskpilot/docs/*`, `deskpilot/scripts/*`, `deskpilot/apps/*`, `deskpilot/services/*`

Goal
Add bounded validation tooling and docs that prove the WebRTC path in-repo and make real-host latency checks explicit for macOS and Windows.

Definition of done
- A dedicated smoke or validation command proves the WebRTC path, fallback behavior, and low-latency input routing as much as practical in-repo.
- The docs explain what the automated checks prove and what still needs a real-host validation pass.
- The release smoke suite includes the new media transport coverage.

Verification
- `npm --prefix deskpilot run smoke:release`
- Add or update WebRTC or host-validation commands introduced by this task.

Notes
- Be explicit about what still needs manual host testing. Do not fake production-grade latency proof in automation.
