# RELEASE_SMOKE_CHECKLIST

Run `npm --prefix deskpilot run smoke:release` before calling the queue-built system ready for another feature pass.

This smoke suite is expected to confirm:
- memory and queue docs are still valid
- sync and signaling still pass their bounded package tests
- the static Hosting build exports a real `apps/web/dist` bundle and the Firebase Hosting config points at that output
- web still covers account sync, prompt flow, separate-screen remote control, session sync, user-facing error mapping, and browser-safe saved-file actions
- macOS host still covers registration, permissions, streaming, input control, safe file browsing, and owner-only storage path building
- Windows host still covers registration, streaming, safe file browsing, and owner-only storage path building
- agent-sdk still covers bounded task execution and protocol-envelope translation
- native-runtime smoke now covers bounded capture capability reporting, frame-pipeline state, input gating, reconnect-quality state, and browser remote-control copy using in-memory persisted session harnesses
- emulator smoke now covers the real persisted loop for account sync, host presence, prompt queue work, transactional queue claiming, session lifecycle, stale cleanup repair paths, browser-safe download actions, and artifact metadata
- no tested web path leaks raw Firebase-style or transport error text

Current emulator smoke limits:
- The smoke flow validates owner-safe upload and download metadata paths, but it still does not move binary file bytes through Storage inside the emulator run.
- The native-runtime smoke flow validates bounded native capability and reconnect logic with stubbed capture and input helpers, but it still does not prove full OS-level capture/control on a real desktop host.
- The deployed web bundle is now a live browser runtime shell, but release smoke still does not exercise a full hosted sign-in round trip against production Firebase services.
