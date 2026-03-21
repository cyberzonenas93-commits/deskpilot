# Task: realtime-smoke-checks

Status: done
Depends on: browser-live-session-history-subscriptions, artifact-browser-linking, transactional-queue-claiming, stale-session-cleanup, stale-device-cleanup, mac-runtime-hardening, windows-runtime-hardening
Files: `deskpilot/docs/*`, `deskpilot/scripts/*`, `deskpilot/apps/*`, `deskpilot/packages/*`, `deskpilot/services/*`

Goal
Prove the live browser runtime, binary transfer path, and stronger cleanup rules behave together.

Definition of done
- Smoke coverage exercises browser auth bootstrap, realtime sync, binary artifact flow, queue claiming, and cleanup behavior as much as practical in emulators.
- The docs explain what the live browser/runtime smoke suite covers and what still requires manual host validation.
- Failures surface as visible test failures instead of quiet skips.

Verification
- `npm --prefix deskpilot run smoke:emulator-product`
- Add or update realtime/browser smoke commands introduced by this task.
- `npm --prefix deskpilot run smoke:release`

Notes
- The emulator smoke now proves browser-safe saved-file actions, transactional queue claims, stale queue/device/session cleanup, and host recovery paths together against the Firestore emulator.
- The release smoke suite now exposes the same coverage through `npm --prefix deskpilot run smoke:realtime`, and the Firestore rules now allow the owner-scoped queue claim/event path used by the live agent runtime.
