# Task: emulator-product-smoke

Status: done
Depends on: web-live-prompt-and-feed, web-live-session-history, mac-live-session-runtime, artifact-metadata-persistence, windows-live-session-runtime
Files: `deskpilot/docs/*`, `deskpilot/scripts/*`, `deskpilot/apps/*`, `deskpilot/packages/*`, `deskpilot/services/*`

Goal
Prove the real integration path works in a repeatable emulator-backed smoke run.

Definition of done
- The smoke suite covers Firestore-backed account sync, prompt queue work, session persistence, and host presence.
- The docs describe the real integration smoke flow and any remaining platform limits.
- Product failures still surface as visible states rather than silent test skips.

Verification
- `npm --prefix deskpilot run smoke:release`
- Add or update the emulator-backed smoke commands introduced by this task.

Notes
- The release smoke suite now includes an emulator-backed Firestore product loop that covers owner account seeding, host presence, prompt queue persistence, persisted sessions, artifact metadata, agent completion, and web rendering over real persisted state.
- Firestore rules were tightened to match the real persisted device, queue item, and upload shapes so the smoke flow fails loudly on schema drift instead of passing around hidden permission errors.
