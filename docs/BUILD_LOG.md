# BUILD_LOG

## Logging Rules
- Add one entry per completed task.
- Keep each entry short and factual.
- Record what changed, how it was verified, and what remains risky.

## 2026-03-18 - release-smoke-and-native-runtime-fixes
- Summary: Fixed transport smoke quality-mode assertion (allow snapshot or host runtime to show viewer-requested quality); signaling now updates qualityMode from host transport_media_state and hosts push profile after applying quality; native-runtime smoke now includes devices in browser snapshot so reconnecting session is not treated as stale and remote-control view shows "Control screen is reconnecting".
- Verification:
  - `npm run smoke:transport`
  - `npm run smoke:native-runtime`
  - `npm run smoke:release`
- Risks: None; full release smoke passes.

## 2026-03-18 - remote-control-truthfulness-and-mac-desktop-product-fixes
- Summary: Fixed the browser remote-control screen to stop claiming live frames before the first fresh host frame arrives, cleared stale cached last-frame replay on host disconnect, moved the Mac first-run `Continue` action above the fold, and gave the Mac desktop shell a dedicated Electron user-data path so other generic Electron apps no longer lock its IndexedDB/auth state.
- Verification:
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - live local browser validation now shows `captureState: "starting"` and “waiting for the first fresh host frame” instead of a false live-frame message when the host is not yet reattached
- Risks:
  - The Mac desktop app now uses a clean dedicated profile, so it no longer carries the earlier shared-Electron auth/session state; the user must complete one fresh desktop sign-in in that new profile before the remote-control host loop can be revalidated end-to-end.

## 2026-03-18 - mac-desktop-live-session-bridge
- Summary: Wired the Mac Electron product shell into the existing realtime host runtime so browser-created remote-control sessions can attach to a real Mac host instead of leaving the remote screen stuck in reconnecting.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - local emulator validation showed the persisted session move to `status: active` with `transportHostConnected: true`
- Risks:
  - This bridge is Mac-only for now; the Windows desktop shell still needs the same product-shell-to-runtime handoff.
  - The local Firestore check was confirmed during the debug validation pass before the final clean relaunch, so the clean build still needs a quick browser-side spot check from the open remote-control screen.

## 2026-03-18 - local-auth-emulator-repair
- Summary: Added explicit auth/firestore/storage/ui emulator ports to `firebase.json` so the local product stack starts Authentication as well as Firestore and Storage, which restores desktop and web email sign-in during local testing.
- Verification:
  - `firebase emulators:start --only auth,firestore,storage,ui`
  - `lsof -nP -iTCP:9099 -sTCP:LISTEN`
- Risks:
  - The emulator UI still warns that it was not initialized separately, even though it comes up on `127.0.0.1:4000`; local testing is unblocked, but Firebase UI-specific init polish is still optional cleanup.

## 2026-03-18 - remote-control-state-honesty-pass
- Summary: Tightened the live remote-control state model so a transport connection no longer marks capture/control as fully ready before the host runtime confirms fresh frames, and the Mac host runtime now persists live-frame session metadata from the capture loop while the desktop renderer immediately reflects the active session id in device presence.
- Verification:
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - live Firestore check showed the remote-control session move from a false “live”/ended state to `captureState: "starting"` with `endedAt: null` while waiting for a fresh host frame
- Risks:
  - The relaunched Mac product shell can still come back on the welcome/onboarding view instead of restoring the signed-in host state, so real remote-control reattach is still blocked until the desktop auth-resume path is repaired.

## 2026-03-17 - scaffold-reset-and-queue-bootstrap
- Summary: Preserved Firebase config, created the `deskpilot/` monorepo scaffold, wrote memory and queue docs, added bounded-task scripts, and hardened the baseline Firebase schema, rules, and indexes.
- Verification:
  - `node deskpilot/scripts/check-memory.mjs`
  - `node deskpilot/scripts/validate-queue.mjs`
  - `node deskpilot/scripts/verify-scaffold.mjs`
  - `firebase emulators:exec --only firestore,storage "echo emulator-parse-ok"`
- Risks:
  - Product code is still intentionally unimplemented.
  - Firestore and storage rules still need emulator tests in a future bounded task.

## 2026-03-17 - shared-types-core
- Summary: Implemented the first real package in `packages/shared-types` with shared DeskPilot vocabulary for accounts, devices, queue items, sessions, uploads, and plain-English result envelopes.
- Verification:
  - `npm --prefix deskpilot/packages/shared-types run build`
  - `npm --prefix deskpilot/packages/shared-types run test`
- Risks:
  - Later packages still need to adopt this vocabulary instead of creating local shapes.

## 2026-03-17 - protocol-envelope
- Summary: Implemented `packages/protocol` with versioned command, prompt, session-signal, and remote-control envelopes plus fixture-based parse and serialize checks.
- Verification:
  - `npm --prefix deskpilot/packages/protocol run build`
  - `npm --prefix deskpilot/packages/protocol run test`
- Risks:
  - Higher-level packages still need to use these envelopes directly instead of inventing local wire shapes.

## 2026-03-17 - permissions-engine-defaults
- Summary: Implemented `packages/permissions-engine` with a default-on permissions evaluator, capability summaries, and visible plain-English notices for full, degraded, and blocked access.
- Verification:
  - `npm --prefix deskpilot/packages/permissions-engine run build`
  - `npm --prefix deskpilot/packages/permissions-engine run test`
- Risks:
  - Platform-specific entitlement probing still needs a later task to plug real OS capability checks into this shared policy.

## 2026-03-17 - sync-engine
- Summary: Implemented `packages/sync-engine` as a bounded account store with remote snapshot reconciliation, local upserts, retry handling, and protocol-driven status updates.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run build`
  - `npm --prefix deskpilot/packages/sync-engine run test`
- Risks:
  - The engine is still memory-backed and needs later tasks to connect it to real persistence and transport layers.

## 2026-03-17 - signaling-shell
- Summary: Implemented `services/signaling` as a startable HTTP shell with a health endpoint, account-scoped session joins, and smoke-tested authenticated versus unauthenticated join handling.
- Verification:
  - `npm --prefix deskpilot/services/signaling run build`
  - `npm --prefix deskpilot/services/signaling run test`
- Risks:
  - The signaling service is still HTTP-only and in-memory; websocket transport and broadcast flows are still queued for later tasks.

## 2026-03-17 - ui-mobile-primitives
- Summary: Implemented `packages/ui` as a framework-free, mobile-first HTML primitive kit for page shells, notices, prompt cards, list rows, and session cards.
- Verification:
  - `npm --prefix deskpilot/packages/ui run build`
  - `npm --prefix deskpilot/packages/ui run test`
- Risks:
  - The UI package is still string-rendered and will need later app tasks to wire these primitives into real route state and interactions.

## 2026-03-17 - web-auth-shell
- Summary: Implemented the first web package surface with signed-out, loading, signed-in, and auth-error shells using the shared UI primitives and plain-English copy.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - The web app is still route-light and needs the next tasks to add account home, devices, and session views on top of this auth boundary.

## 2026-03-17 - web-account-home
- Summary: Extended the web package with a simple account-home renderer that shows empty and populated summaries for linked devices, active sessions, and queue depth.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Device-level detail and synced lists still need their own follow-up tasks.

## 2026-03-17 - web-devices-page
- Summary: Extended the web package with a devices page that reads from the shared sync snapshot and renders friendly empty, online, and offline states.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Device-level drill-down, session launch actions, and live refresh still need the next queued tasks.

## 2026-03-17 - web-device-detail-shell
- Summary: Extended the web package with a device detail shell that stays tied to one device and handles valid, missing, and stale route states in plain-English.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Prompt flow, permissions banners, and live session actions are still placeholder sections until the next web tasks land.

## 2026-03-17 - web-prompt-ui
- Summary: Extended the web package with a mobile-first prompt composer and result flow backed by protocol request and response envelopes.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Prompt transport and session wiring are still pending; this task only covers the web-side compose and result experience.

## 2026-03-17 - web-permissions-notice
- Summary: Extended the web package with a shared permissions notice driven by `permissions-engine`, and surfaced it in prompt and device-detail flows.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - The live remote-session views still need to reuse this notice once those screens land.

## 2026-03-17 - web-remote-session-shell
- Summary: Extended the web package with an account-scoped remote session shell that starts from the signaling join result and handles create, reconnect, and rejection states.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Remote control itself still needs its own dedicated screen, and live session history/sync still need the next queued tasks.

## 2026-03-17 - web-remote-control-screen
- Summary: Extended the web package with a dedicated remote control screen that stays separate from prompting and keeps permissions visible while live control state changes.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Session history and live session sync still need the next queued tasks to make the overall web experience feel complete.

## 2026-03-17 - web-session-history
- Summary: Extended the web package with a simple session-history view that keeps active and past help sessions readable in plain-English on small screens.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Session history is still static until the next task wires it directly to live sync updates.

## 2026-03-17 - web-session-sync
- Summary: Connected the web live-session view to the shared sync engine so the page can refresh, reconnect, and recover from stale local session state using synced account snapshots.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - The web experience still needs a plain-English activity feed so prompt and session updates feel cohesive instead of split across separate screens.

## 2026-03-17 - web-plain-english-feed
- Summary: Extended the web package with a short plain-English activity feed that translates sync, queue, permission, and connection events into readable user-facing updates.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - The next gaps are on the host side; the web surface is now broad enough that desktop registration and permissions work should land next.

## 2026-03-17 - mac-host-shell
- Summary: Implemented the macOS host shell package with first-launch and signed-in frames plus a protocol-backed boot envelope that is ready for registration work.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - The host shell is still static until device registration, permissions checks, and streaming tasks wire in real host state.

## 2026-03-17 - mac-host-registration
- Summary: Connected the macOS host package to the shared sync engine so the host can create or refresh its device record with plain-English success, retry, and conflict feedback.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - The host can now register itself locally, but permissions and streaming state are still separate follow-up tasks.

## 2026-03-17 - mac-permissions-check
- Summary: Added a macOS permission-check surface that uses the shared default-on permissions policy and keeps full, partial, and blocked capability states readable inside the host app.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - The permissions UI is ready, but live streaming and input control still need to connect these states to real host behavior.

## 2026-03-17 - mac-streaming-base
- Summary: Added a signaling-compatible macOS streaming base that can announce screen readiness, stop a stream, and surface signaling disconnects without mixing in input control yet.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - Input control is still intentionally separate and needs the next task to connect permissions to controllable actions.

## 2026-03-17 - mac-input-control
- Summary: Added bounded macOS mouse and keyboard control hooks that only accept supported remote-control actions when the stream is live and input permission is still allowed.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - The mac host lane is functionally scaffolded, but Windows host parity and later shared agent/storage work are still pending.

## 2026-03-17 - windows-host-shell
- Summary: Implemented the Windows host shell package with first-launch and signed-in frames plus a protocol-backed boot envelope for later registration and streaming tasks.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Windows registration and streaming still need the next queue items before the host can mirror the mac path.

## 2026-03-17 - windows-host-registration
- Summary: Connected the Windows host package to the shared sync engine so the host can create or refresh its device record with plain-English success, retry, and duplicate-device feedback.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Windows streaming still needs to land before the host can mirror the mac screen-sharing path.

## 2026-03-17 - windows-streaming-base
- Summary: Added a signaling-compatible Windows streaming base that can announce screen readiness, stop a stream, and surface signaling disconnects without mixing in later control work.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Shared agent execution, safe file access, storage, and user-facing error polish still need the remaining queue items.

## 2026-03-17 - agent-sdk-runner
- Summary: Implemented the first `agent-sdk` package surface as a bounded task runner with lifecycle tracking, permission evaluation, protocol-event hooks, and plain-English task results.
- Verification:
  - `npm --prefix deskpilot/packages/agent-sdk run build`
  - `npm --prefix deskpilot/packages/agent-sdk run test`
- Risks:
  - The next task still needs to adapt internal runner events into DeskPilot protocol envelopes for upstream consumers.

## 2026-03-17 - agent-codex-adapter
- Summary: Added a small Codex adapter layer that translates agent tasks and results into DeskPilot command and response envelopes, with short plain-English failure envelopes.
- Verification:
  - `npm --prefix deskpilot/packages/agent-sdk run build`
  - `npm --prefix deskpilot/packages/agent-sdk run test`
- Risks:
  - Safe path handling, storage ownership rules, and user-facing observability still need the last queue items.

## 2026-03-17 - file-browser-safe-paths
- Summary: Added a shared safe-path file-browsing evaluator and thin desktop wrappers so macOS and Windows hosts only expose allowed roots and block traversal attempts with plain-English copy.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Upload/storage ownership and shared user-facing observability still need the remaining queue items.

## 2026-03-17 - storage-owner-paths
- Summary: Added owner-scoped upload and artifact path builders for both desktop apps and confirmed that the existing storage rules still match those planned account-scoped prefixes.
- Verification:
  - Reviewed `storage.rules` against the implemented `accounts/{accountId}/uploads/{deviceId}/...` and `accounts/{accountId}/artifacts/{sessionId}/...` paths
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Shared user-facing observability and final release smoke checks still need the last queue items.

## 2026-03-17 - observability-user-facing-errors
- Summary: Added shared plain-English error mapping across sync, signaling, and auth flows so the web UI can show short guidance instead of raw transport or Firebase-style failure text.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`

## 2026-03-17 - windows-runtime-hardening
- Summary: Hardened the Windows live-session runtime with persisted-session recovery on startup, clearer reconnect messaging, and a panic-disconnect path that keeps presence and session state aligned after interruptions.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Native Windows capture and control are still shell-level runtime integrations rather than deep OS adapters.

## 2026-03-17 - realtime-smoke-checks
- Summary: Expanded the emulator product smoke to cover browser-safe download actions, transactional queue claiming, stale queue/session/device cleanup, and the owner-scoped queue rules needed by the live agent loop.
- Verification:
  - `npm --prefix deskpilot run smoke:emulator-product`
  - `npm --prefix deskpilot run smoke:realtime`
  - `npm --prefix deskpilot run smoke:release`
  - `npm --prefix deskpilot run memory:check`
  - `npm --prefix deskpilot run queue:validate`
- Risks:
  - Emulator smoke still validates Storage metadata and browser-safe path resolution rather than end-to-end binary byte transfer.

## 2026-03-17 - phase10-native-runtime-queue
- Summary: Added the phase-10 native-runtime queue, documented the new phase in `PHASE_PLAN.md`, and created bounded task cards for macOS, Windows, browser remote-control UX, shared session quality, and native-runtime smoke coverage.
- Verification:
  - `npm --prefix deskpilot run queue:validate`
  - `npm --prefix deskpilot run queue:next`
- Risks:
  - Native host integration is still the next implementation lane; this task only defined the bounded execution path.

## 2026-03-17 - mac-native-capture-capability
- Summary: Added a bounded native Mac capture capability probe, tied that capability to the current Mac stream state, and surfaced the result in the Mac streaming shell with plain-English copy.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - This task only reports native capture readiness. It does not produce live frames yet.

## 2026-03-17 - mac-native-session-frame-pipeline
- Summary: Added a bounded Mac frame pipeline, a real screenshot-backed frame capture hook, and runtime state that keeps the latest frame summary attached to the live session shell.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - The Mac pipeline currently captures bounded still frames. It is not yet a continuous low-latency remote-video stream.

## 2026-03-17 - mac-native-input-gating
- Summary: Added native Mac input capability reporting, action-aware input support checks, and a pluggable native dispatch path so unsupported control actions fail clearly instead of appearing silently accepted.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - The default Mac input path still depends on local helper availability, and pointer-quality control remains bounded rather than production-grade.
- Risks:
  - Only the final release smoke-check task remains.

## 2026-03-17 - release-smoke-checks
- Summary: Added a repeatable release smoke script and checklist, then ran the full suite across queue docs, sync, signaling, web, macOS, Windows, and agent-sdk surfaces.
- Verification:
  - `npm --prefix deskpilot run smoke:release`
- Risks:
  - No known blockers remain in the current queue-built scaffold.

## 2026-03-17 - runtime-docs-and-phase-queue
- Summary: Added the missing runtime architecture docs, extended the phase plan into real product work, created bounded phase-5 through phase-8 task cards, and relaxed queue validation so the finished scaffold queue could grow into the real implementation queue.
- Verification:
  - `node deskpilot/scripts/check-memory.mjs`
  - `node deskpilot/scripts/validate-queue.mjs`
  - `npm --prefix deskpilot run queue:next`
- Risks:
  - Real Firebase runtime wiring is still the next dependency for product-grade persistence.

## 2026-03-17 - firebase-runtime-config
- Summary: Added shared Firebase client and admin bootstrap helpers with env-driven config, explicit Firestore emulator support, and the minimal root workspace dependencies needed for real persistence work.
- Verification:
  - `npm --prefix deskpilot install`
  - `npm --prefix deskpilot/packages/sync-engine run build`
  - `npm --prefix deskpilot/services/signaling run build`
- Risks:
  - The runtime can now create Firestore clients, but no product reads or writes use them yet.

## 2026-03-17 - firebase-account-sync-read-model
- Summary: Extended `packages/sync-engine` with a Firestore-backed account snapshot reader and thin live-sync adapter that map persisted account, device, queue, and session records into the existing sync snapshot shape.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run build`
  - `npm --prefix deskpilot/packages/sync-engine run test`
- Risks:
  - Product writes and service-owned session lifecycle updates still need their own runtime tasks.

## 2026-03-17 - firebase-device-presence-writes
- Summary: Added an owner-scoped Firestore device upsert helper in `packages/sync-engine`, then updated the macOS and Windows host registration flows so they can persist real device presence and surface blocked versus retryable persistence failures in plain-English.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Device heartbeat loops and service-owned session lifecycle updates still need later runtime tasks.

## 2026-03-17 - firebase-prompt-queue-persistence
- Summary: Added a real persisted prompt queue handoff that turns a `prompt_request` envelope into an owner-scoped queue item plus a queued device command carrying the full prompt payload.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run build`
  - `npm --prefix deskpilot/packages/sync-engine run test`
- Risks:
  - Web submission and agent claiming still need to adopt the new persisted prompt handoff.

## 2026-03-17 - web-live-account-and-device-data
- Summary: Added async Firestore-backed web loaders for account home, devices, and device detail so the existing mobile-first views can render real synced account state and keep sync failures plain-English.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Prompt submission, feed updates, and session lifecycle still need to move onto the new persisted runtime path.

## 2026-03-17 - web-live-prompt-and-feed
- Summary: Wired the web prompt surface into the persisted queue write path, added live prompt-status rendering from persisted queue items, and added a Firestore-backed plain-English feed loader on top of the real sync path.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Session lifecycle is still in-memory, so the next end-to-end loop step depends on persisted signaling state.

## 2026-03-17 - signaling-session-persistence
- Summary: Moved the signaling session lifecycle onto a persisted path so joins, active stream state, reconnect state, and stop state can all be written through Firestore-backed session records.
- Verification:
  - `npm --prefix deskpilot/services/signaling run build`
  - `npm --prefix deskpilot/services/signaling run test`
- Risks:
  - The mac and agent runtimes still need to consume these persisted session transitions for a full end-to-end loop.

## 2026-03-17 - mac-host-live-presence
- Summary: Added a real mac host presence loop with start, heartbeat, and reconnecting retry states so the persisted device record stays fresh and the host can surface offline recovery clearly.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - The mac session runtime still needs to drive these device presence updates from persisted live session state.

## 2026-03-17 - mac-live-session-runtime
- Summary: Switched the mac stream wrapper onto the persisted signaling path, aligned host presence with the current live session id, and added a small live-session runtime for start, reconnect, and stop.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
- Risks:
  - Artifact persistence still needs its own queue slice.

## 2026-03-17 - agent-queue-execution
- Summary: Added a Firestore-backed agent queue executor that reads queued prompt work, claims one item at a time, persists progress events, and finalizes queue state with plain-English completion or failure summaries.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run build`
  - `npm --prefix deskpilot/packages/agent-sdk run build`
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/packages/agent-sdk run test`
- Risks:
  - Artifact metadata persistence is the next queue slice.

## 2026-03-17 - artifact-metadata-persistence
- Summary: Added persisted upload and artifact metadata to the shared account snapshot, plus owner-scoped host writers and safe file summaries in web and host surfaces.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Web live session history still needs to render the richer persisted session and result state.

## 2026-03-17 - web-live-session-history
- Summary: Finished the persisted web session-history slice by loading remote-session, remote-control, and history views from Firestore-backed sync state, including reconnecting and terminal session copy plus safe saved-file summaries.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Windows host presence/runtime and the emulator smoke loop are still pending.

## 2026-03-17 - windows-live-presence
- Summary: Added a real Windows host presence loop with start, heartbeat, and reconnecting retry behavior, and surfaced readable host-status state in the Windows host shell.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - The Windows persisted session runtime and emulator smoke coverage are still pending.

## 2026-03-17 - windows-live-session-runtime
- Summary: Switched the Windows stream wrapper onto the persisted signaling path, aligned host presence with the current live session id, and added a small Windows live-session runtime for start, reconnect, and stop.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
  - `npm --prefix deskpilot/services/signaling run build`
  - `npm --prefix deskpilot/services/signaling run test`
- Risks:
  - Emulator-backed end-to-end smoke coverage is still pending.

## 2026-03-17 - emulator-product-smoke
- Summary: Added an emulator-backed product smoke run for the real persisted DeskPilot loop, updated the release smoke command to include it, aligned Firestore rules with the live device/queue/upload shapes, and ensured the agent executor writes plain-English progress and completion summaries back into queue state.
- Verification:
  - `npm --prefix deskpilot/packages/agent-sdk run build`
  - `npm --prefix deskpilot/packages/agent-sdk run test`
  - `npm --prefix deskpilot run smoke:emulator-product`
  - `npm --prefix deskpilot run smoke:release`
- Risks:
  - Native capture/control depth and binary Storage upload coverage still belong to the later polish/deploy phase.

## 2026-03-17 - polish-and-deploy-pass
- Summary: Polished the shared web UI, fixed prompt id generation and empty-state sync error handling, added lease-aware queue claiming plus stale-session cleanup, replaced the broken Hosting SSR placeholder with a real static export, and finalized setup, security, deployment, limitations, and runtime docs for the MVP.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/packages/agent-sdk run test`
  - `npm --prefix deskpilot/services/signaling run test`
  - `node deskpilot/scripts/hosting-sanity.mjs`
  - `npm --prefix deskpilot run smoke:release`
  - `npm --prefix deskpilot run memory:check`
  - `npm --prefix deskpilot run queue:validate`
- Risks:
  - The hosted surface is still a static MVP shell rather than a full interactive browser runtime.
  - Binary Storage transfer and deep native capture/control still remain outside the current MVP.

## 2026-03-17 - browser-auth-live-runtime
- Summary: Replaced the old preview export with a real browser runtime shell, added Firebase Auth client bootstrap plus first-sign-in account document bootstrap, and bundled a live browser app that reacts to sign-in and sign-out without rebuilding the page.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Realtime browser subscriptions for devices, prompts, feed items, and session history still belong to the next queue slices.
  - Browser file transfer and stronger queue/runtime cleanup are still pending.

## 2026-03-17 - browser-live-device-subscriptions
- Summary: Extended the shared Firestore account sync with listener subscriptions, kept one live account/device sync open inside the browser runtime, and turned the `/devices/` route into a realtime plain-English device view.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Prompt/feed/session routes still need to move from placeholders to live browser subscriptions.

## 2026-03-17 - browser-live-prompt-feed-subscriptions
- Summary: Added a live browser prompt composer on top of the persisted queue path, wired prompt submission into real queue writes from the browser session, and turned the `/feed/` route into a live plain-English activity view.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Session history and live session route copy still need to move from placeholder/runtime-summary state into richer live browser subscriptions.

## 2026-03-17 - browser-live-session-history-subscriptions
- Summary: Turned the browser `/history/`, `/session/`, and `/remote-control/` routes into live realtime views over persisted session records, while keeping session summary separate from the control screen.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Binary upload/download, transactional queue claims, and stale cleanup are still queued behind the live browser read surfaces.

## 2026-03-17 - binary-upload-flow
- Summary: Added a real browser upload path on top of Firebase Storage, introduced owner-safe upload-plan helpers in `sync-engine`, and wired the `/devices/` route to upload a chosen file and persist matching upload metadata.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Browser download links, artifact linking, transactional queue claims, and cleanup flows are still pending.

## 2026-03-17 - binary-download-flow
- Summary: Added an owner-safe saved-file download resolver in `sync-engine`, wired the browser `/devices/` route to open files by `uploadId`, and kept Storage paths out of the rendered browser UI while surfacing plain-English retry guidance.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Artifact linking across feed, history, and session surfaces still belongs to the next task.
  - Emulator smoke coverage for binary transfer is still pending.

## 2026-03-17 - artifact-browser-linking
- Summary: Added linked saved-file sections to the live browser feed and session screens, reused the owner-safe `uploadId` action path across those views, and kept file actions secondary to the main plain-English work summary.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Binary transfer still needs emulator smoke coverage later in phase 9.

## 2026-03-17 - transactional-queue-claiming
- Summary: Moved queue claiming onto a collision-safe claim helper, updated the agent executor to fall through to the next ready item if one claim loses the race, and refreshed claim leases on progress updates so healthy workers keep ownership while stale claims remain recoverable.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/packages/agent-sdk run test`
- Risks:
  - Stale-session and stale-device cleanup still need to adopt the stronger claim/runtime semantics.

## 2026-03-17 - stale-session-cleanup
- Summary: Upgraded stale-session cleanup to sweep persisted sessions by account even after a restart, differentiated reconnecting stale-session copy from generic stale-session copy, and added safe queue-claim cleanup so abandoned `claimed` and `in_progress` work no longer linger indefinitely.
- Verification:
  - `npm --prefix deskpilot/services/signaling run build`
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/packages/sync-engine run test`
- Risks:
  - Device-heartbeat cleanup and the final host hardening slices were still pending behind this change.

## 2026-03-17 - stale-device-cleanup
- Summary: Added a stale-device heartbeat sweeper in `sync-engine` and taught the Mac and Windows presence runtimes to adopt downgraded persisted device records so both host shells can mirror `needs_attention` state cleanly.
- Verification:
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Host runtime startup and panic/recovery behavior still needed a final hardening pass.

## 2026-03-17 - mac-runtime-hardening
- Summary: Hardened the Mac live-session runtime so startup can recover an unfinished persisted session instead of re-announcing it blindly, and added a panic-disconnect path that closes the session cleanly with clearer safety messaging.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/services/signaling run test`
- Risks:
  - Windows runtime hardening and the final realtime smoke pass still remain.

## 2026-03-17 - mac-remote-session-hardening
- Summary: Taught the Mac live-session runtime to persist capture, control, and quality state back into the signaling session record, kept reconnect and panic-disconnect previews coherent, and surfaced clearer session-quality and control-mode copy in the Mac streaming shell.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/services/signaling run test`
- Risks:
  - Windows native capture, input, and matching remote-session hardening still remain in phase 10.

## 2026-03-17 - windows-native-capture-capability
- Summary: Added a bounded native Windows capture probe, threaded the capture capability into stream/runtime state, and surfaced ready, blocked, and unavailable capture copy directly in the Windows streaming shell.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Windows frame production, input gating, and persisted runtime quality state still remain in phase 10.

## 2026-03-17 - windows-native-session-frame-pipeline
- Summary: Added a bounded Windows frame pipeline, wired frame state into the live-session runtime, and surfaced the latest frame summary in the Windows streaming shell.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Windows native input and persisted runtime quality/control state still remain in phase 10.

## 2026-03-17 - windows-native-input-gating
- Summary: Added Windows native input capability detection, permission-aware input gating, and a bounded native control dispatcher so supported pointer, scroll, and keyboard actions can flow through one safe host path.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Windows remote-session quality persistence and browser-facing remote-control polish still remain in phase 10.

## 2026-03-17 - windows-remote-session-hardening
- Summary: Taught the Windows live-session runtime to persist capture, control, and quality state back into the signaling session record, kept reconnect and panic-disconnect previews coherent, and surfaced clearer session-quality and control-mode copy in the Windows streaming shell.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
  - `npm --prefix deskpilot/services/signaling run test`
- Risks:
  - Browser remote-control UX, shared reconnect hardening, and native-runtime smoke coverage still remain in phase 10.

## 2026-03-17 - browser-remote-control-ux-hardening
- Summary: Refined the browser remote-control surface so it now explains control mode, session quality, live-view state, and degraded runtime conditions in plain English without turning the screen into a debug wall.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Shared reconnect-state hardening and the final native-runtime smoke pass still remain in phase 10.

## 2026-03-17 - session-quality-and-reconnect-hardening
- Summary: Tightened shared runtime-health persistence so reconnecting sessions refresh their signal timestamp more clearly, then surfaced the same quality and reconnect story on the browser session screens instead of only the control screen.
- Verification:
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - The final native-runtime smoke pass still remains in phase 10.

## 2026-03-17 - native-runtime-smoke-checks
- Summary: Added a dedicated native-runtime smoke command that exercises bounded capture capability, frame-pipeline state, input gating, reconnect-quality persistence, and browser remote-control copy with in-memory persisted sessions, then folded that command into the release smoke suite.
- Verification:
  - `npm --prefix deskpilot run smoke:native-runtime`
  - `npm --prefix deskpilot run smoke:release`
- Risks:
  - Native smoke still uses bounded stubbed capture and input helpers, so full macOS and Windows desktop validation remains a manual production-readiness step.

## 2026-03-18 - phase11-realtime-transport-queue
- Summary: Added the bounded Phase 11 queue for realtime transport work, covering transport wiring, browser frame rendering, low-latency input, performance tuning, quality modes, and real-host validation without reopening earlier foundation phases.
- Verification:
  - `npm --prefix deskpilot run queue:validate`
  - `npm --prefix deskpilot run queue:next`
- Risks:
  - `queue:next` intentionally returned no ready pending task until task `76` was marked done, so the next implementation step needed a queue status update before work could continue.

## 2026-03-18 - frame-transport-layer
- Summary: Added a bounded realtime websocket transport lane to signaling, extended the shared protocol with transport messages and quality profiles, and taught both desktop runtimes to publish repeated live frames into that transport after the persisted session is active.
- Verification:
  - `npm --prefix deskpilot/services/signaling run build`
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - The browser still needs a dedicated live render loop before the transport feels like a usable remote desktop surface.

## 2026-03-18 - browser-frame-render-loop
- Summary: Added a dedicated browser live-viewer surface on the remote-control route, opened a viewer transport websocket from the browser runtime, and updated the DOM frame surface directly so live frames stay smooth without rerendering the whole page.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - The live viewer is still websocket image transport, so deeper media transport work still needs a later bounded phase.

## 2026-03-18 - input-low-latency-loop
- Summary: Routed bounded pointer, keyboard, and scroll input through the live transport path, kept control permission and reconnect gating authoritative, and tightened the browser-side control loop with focus checks and pointer throttling.
- Verification:
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Windows transport-input fidelity still needs explicit real-host validation beyond the bounded in-repo runtime checks.

## 2026-03-18 - session-performance-tuning
- Summary: Tightened the realtime session loop with host reconnect backoff, cleaner persisted reconnect copy, direct frame replacement in the browser, and quality-aware frame scheduling so live transport state is easier to read and less likely to backlog.
- Verification:
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - The transport is smoother now, but it still uses websocket image frames instead of a lower-latency media channel.

## 2026-03-18 - quality-mode-switching
- Summary: Added low, balanced, and high quality selection to the browser remote-control screen, persisted that choice through the signaling transport state, and taught both host runtimes to apply the updated frame profile during live sessions.
- Verification:
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
  - `npm --prefix deskpilot/services/signaling run test`
- Risks:
  - Quality switching currently tunes bounded frame cadence and copy, not a deeper codec or bandwidth controller.

## 2026-03-18 - real-host-validation
- Summary: Added a dedicated realtime transport smoke command, folded it into the release suite, and documented what the automated transport smoke proves versus what still needs manual macOS and Windows host validation.
- Verification:
  - `npm --prefix deskpilot run smoke:transport`
  - `npm --prefix deskpilot run smoke:release`
- Risks:
  - Automated transport smoke still uses bounded frame and input helpers, so real-host latency and OS-specific input fidelity still need manual validation before production rollout.

## 2026-03-18 - phase12-media-transport-queue
- Summary: Added the bounded Phase 12 queue for true media transport work, covering WebRTC signaling, host media publication, browser playback, hybrid fallback, lower-latency control, and validation tooling without replacing the earlier runtime foundations.
- Verification:
  - `npm --prefix deskpilot run queue:validate`
- Risks:
  - The queue only frames the work. Real media and validation still had to land in later phase-12 tasks.

## 2026-03-18 - webrtc-signaling
- Summary: Extended the shared transport protocol and signaling service so the existing `/transport` websocket can relay WebRTC offers, answers, ICE candidates, and transport-media state while keeping persisted session status authoritative.
- Verification:
  - `npm --prefix deskpilot/packages/protocol run build`
  - `npm --prefix deskpilot/packages/protocol run test`
  - `npm --prefix deskpilot/services/signaling run test`
- Risks:
  - Signaling still coordinates the session rather than relaying media itself, so difficult peer-to-peer networks still need a later TURN-aware phase.

## 2026-03-18 - webrtc-host-stream
- Summary: Taught the Mac and Windows realtime host runtimes to create a WebRTC peer, publish a live video track from the existing capture loop, restart negotiation when the first viewer arrives, and keep websocket frame fallback intact.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - The host runtimes still use bounded local capture helpers and a single live peer shape rather than a wider multi-viewer media model.

## 2026-03-18 - webrtc-browser-player
- Summary: Added a browser `RTCPeerConnection` and `<video>` playback surface to the remote-control route so DeskPilot can render negotiated live media without widening the existing control UI.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - The browser still depends on websocket fallback for media when WebRTC is unavailable, and browser-specific latency still needs real-host validation.

## 2026-03-18 - hybrid-transport-layer
- Summary: Kept the transport websocket as the signaling and fallback lane, taught browser and hosts to prefer WebRTC when healthy, and fixed quality-state propagation so fast control messages still update shared session state.
- Verification:
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - The fallback model is healthy now, but there is still no TURN service or adaptive network policy for harder peer-to-peer environments.

## 2026-03-18 - input-latency-optimization
- Summary: Switched browser quality and input actions to prefer the live control channel when it is open, kept permission and reconnect gating authoritative, and preserved websocket control as the safe fallback path.
- Verification:
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Lower-latency control is now real, but keyboard-layout edge cases and scroll feel still need manual checks on physical hosts.

## 2026-03-18 - host-validation-tools
- Summary: Added a real `smoke:webrtc` command for negotiated media, folded it into the release smoke suite, and documented what the automated checks prove versus what still needs manual Mac and Windows host validation.
- Verification:
  - `npm --prefix deskpilot run smoke:webrtc`
  - `npm --prefix deskpilot run smoke:release`
- Risks:
  - The smoke proves bounded media negotiation and control flow, but production connectivity and latency still need real-host measurement on representative networks.

## 2026-03-18 - phase13-ui-system-queue
- Summary: Added the bounded Phase 13 queue for the DeskPilot icon-driven UI refresh so brand assets, shared tokens, live browser reskinning, and UI documentation could land without widening the runtime scope.
- Verification:
  - `npm --prefix deskpilot run queue:validate`
- Risks:
  - The queue only framed the visual work. The actual premium surface refresh still depended on the later phase-13 tasks.

## 2026-03-18 - brand-asset-pipeline
- Summary: Imported the provided DeskPilot icon pack into the web app, wired the browser document and manifest to the shipped brand assets, and taught the static export step to publish those icons with the live browser bundle.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
- Risks:
  - The current icon pipeline is web-focused. Native installer and desktop packaging surfaces still need their own adoption pass if those products begin shipping branded binaries.

## 2026-03-18 - premium-ui-tokens-and-components
- Summary: Rebuilt the shared UI package around a calm navy DeskPilot token set with rounded cards, restrained status chips, premium buttons, mobile-first fields, viewer surfaces, and compact metric tiles derived from the brand icon.
- Verification:
  - `npm --prefix deskpilot/packages/ui run test`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - The shared system is strongest on the web surfaces today. Desktop-native views still need a dedicated pass if they should visually match the browser runtime one for one.

## 2026-03-18 - live-web-screen-reskin
- Summary: Applied the new shared DeskPilot UI system across the live web routes so devices, prompts, feed, history, session, and remote-control surfaces feel calmer and more premium while preserving the existing live runtime data flow and test selectors.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - The reskin keeps the current screen architecture intact, so future screen growth should stay disciplined or the new calm visual system will become busy again.

## 2026-03-18 - ui-system-docs-and-smoke
- Summary: Documented the shipped DeskPilot UI system, updated memory to capture the brand lane, and kept the shared UI plus web verification current so Phase 13 can close cleanly.
- Verification:
  - `npm --prefix deskpilot/packages/ui run test`
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot run queue:validate`
  - `npm --prefix deskpilot run memory:check`
- Risks:
  - The current docs describe the shipped browser-first system. If native desktop surfaces are reskinned later, the UI doc should be extended rather than forked.

## 2026-03-18 - phase14-production-connectivity-queue
- Summary: Added a bounded production-connectivity queue so TURN/STUN support, ICE hardening, adaptive transport, latency measurement, and network validation could land without widening the runtime surface.
- Verification:
  - `npm --prefix deskpilot run queue:validate`
- Risks:
  - The queue only frames the work. Real cross-network confidence still depends on the later phase-14 transport tasks and validation.

## 2026-03-18 - stun-turn-integration
- Summary: Added shared STUN and TURN config resolution in the protocol layer, pushed runtime ICE server config into the browser bundle, and taught the Mac and Windows realtime runtimes to open peers with the resolved ICE server list.
- Verification:
  - `npm --prefix deskpilot/packages/protocol run test`
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - DeskPilot can now consume TURN and STUN config, but this repo still does not provision or validate a production relay service by itself.

## 2026-03-18 - ice-candidate-handling
- Summary: Buffered remote ICE candidates until remote descriptions were ready in the browser and both native hosts, and added relay sequencing metadata in signaling so late or reordered candidate delivery is easier to apply and debug.
- Verification:
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Candidate timing is much safer now, but the transport still needs adaptive tuning and real-network validation before it can be considered production-grade.

## 2026-03-18 - adaptive-bitrate-system
- Summary: Added a shared adaptive transport profile in the protocol package, sampled bounded WebRTC stats on the Mac and Windows hosts, and taught signaling to mirror the host’s effective media profile so quality intent and actual sender settings stay aligned.
- Verification:
  - `npm --prefix deskpilot/packages/protocol run test`
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - DeskPilot now adapts bitrate and frame cadence from live metrics, but it still needs explicit resolution scaling and richer latency reporting before the full production-connectivity phase is complete.

## 2026-03-18 - resolution-scaling
- Summary: Extended the shared transport profile with sender-side resolution scaling, applied that scaling through the node WebRTC sender parameters, and kept the effective scale visible in host runtime state and signaling-normalized transport profiles.
- Verification:
  - `npm --prefix deskpilot/packages/protocol run test`
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Sender-side scaling is now real, but the browser still needs explicit latency metrics and the phase still needs a focused smoke pass for pressured-network behavior.

## 2026-03-18 - latency-measurement
- Summary: Added bounded browser and host latency metrics for websocket RTT, fallback frame delay, sampled WebRTC transport stats, and input delay, and threaded those internal metrics through signaling snapshots without widening the live UI.
- Verification:
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/services/signaling run test`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - Metrics are now available internally, but they still need real-host comparison against physical network conditions before they should drive stronger automated policy.

## 2026-03-18 - network-condition-testing
- Summary: Added `smoke:connectivity`, folded it into the release suite, proved ICE metadata, adaptive bitrate and resolution scaling, websocket RTT and fallback frame delay measurement, and fixed a verified host reconnect bug so renegotiation resumes cleanly after transport loss.
- Verification:
  - `npm --prefix deskpilot run smoke:connectivity`
  - `npm --prefix deskpilot run smoke:webrtc`
  - `npm --prefix deskpilot run smoke:transport`
  - `npm --prefix deskpilot run smoke:release`
  - `npm --prefix deskpilot run queue:validate`
- Risks:
  - The new smoke proves the bounded production-connectivity path, but real TURN deployment, real NAT traversal, and physical-host latency still need manual validation outside the repo.

## 2026-03-18 - phase15-real-world-validation
- Summary: Added the bounded Phase 15 queue, shipped a real TURN deployment pack plus relay validation, added deterministic network-matrix and baseline-capture tooling, hardened reconnect ownership in the native transport runtimes, and finalized the operator runbook for physical Mac and Windows validation.
- Verification:
  - `node deskpilot/scripts/render-turn-config.mjs --stdout`
  - `npm --prefix deskpilot run smoke:turn-relay`
  - `node deskpilot/scripts/network-condition-smoke.mjs`
  - `npm --prefix deskpilot run smoke:network-matrix`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - TURN validation is real, but still local to this machine. Public TURN deployment, cross-NAT behavior, and physical host baselines still need manual field runs.

## 2026-03-18 - release-smoke-test-stability
- Summary: Fixed a verified release-validation blocker by lazy-loading the native Node WebRTC module, injecting fake frame decode paths into the host realtime transport tests, and forcing the Mac and Windows host test runners to exit after green assertions so the full release smoke can complete reliably.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
  - `npm --prefix deskpilot run smoke:release`
- Risks:
  - The host test leak is now contained to test infrastructure, but the underlying post-test handle that requires `--test-force-exit` should still be traced later if we want perfectly clean test teardown without the force-exit flag.

## 2026-03-18 - web-landing-and-auth
- Summary: Added the phase-16 productization queue, turned the browser signed-out state into a real landing flow, and wired email sign up, email login, and password reset into the existing live Firebase browser runtime while preserving Google and emulator sign-in as secondary options.
- Verification:
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot run queue:validate`
- Risks:
  - The signed-out browser flow is now much friendlier, but onboarding, empty states, settings, and the desktop app shell still need to land before DeskPilot feels complete to a first-time user.

## 2026-03-18 - web-onboarding-flow
- Summary: Turned the browser home route into a real first-run guide that uses account and device state to explain what is done, what still needs attention, and the calmest next action.
- Verification:
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/web run build`
- Risks:
  - Onboarding is now clear on the home route, but the rest of the web product still needs friendlier empty states and more product-like navigation around it.

## 2026-03-18 - web-empty-states
- Summary: Reworked the route-level empty and not-ready states so the browser product now explains no-device, device-not-ready, no-live-session, and no-history cases with one plain-English next step.
- Verification:
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/web run build`
- Risks:
  - The guidance is now friendlier, but the web product still needs a stronger navigation shell and a clearer settings/profile area before the overall product feels complete.

## 2026-03-18 - web-navigation-and-settings
- Summary: Promoted Files and Settings into the signed-in product shell, hid lower-level activity/session routes from the main navigation, loaded app settings into the live account snapshot, and added a friendly settings screen that saves profile plus prompt preferences back into the existing account model.
- Verification:
  - `npm --prefix deskpilot/apps/web run test`
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/packages/sync-engine run test`
  - `npm --prefix deskpilot/packages/sync-engine run build`
- Risks:
  - The web product shell now feels coherent, but the desktop experience still needs a real app wrapper before DeskPilot feels trustworthy end to end.

## 2026-03-18 - desktop-product-shells
- Summary: Wrapped the Mac and Windows host runtimes in thin Electron product shells with welcome, auth, onboarding, permission, ready-state, and background-running UX, while keeping the existing host runtime, sync, and transport logic intact.
- Verification:
  - `npm --prefix deskpilot/apps/desktop-mac run build`
  - `npm --prefix deskpilot/apps/desktop-windows run build`
  - `npm --prefix deskpilot/apps/desktop-mac run test`
  - `npm --prefix deskpilot/apps/desktop-windows run test`
- Risks:
  - The desktop shells are now real launchable app entries, but they still need packaging and signing before they become normal end-user installers.

## 2026-03-18 - product-ux-smoke-checks
- Summary: Added `smoke:product-ux`, folded it into the release suite, and locked the web landing/auth flow plus the Mac and Windows first-run shells behind one focused product smoke lane.
- Verification:
  - `npm --prefix deskpilot run smoke:product-ux`
  - `npm --prefix deskpilot run queue:validate`
  - `npm --prefix deskpilot run memory:check`
- Risks:
  - Product smoke now covers the main first-run UI paths, but actual human walkthroughs on a packaged desktop build are still needed before calling the product fully polished.

## 2026-03-18 - web-text-input-focus-fix
- Summary: Fixed a verified browser-product bug where auth and settings text fields only accepted one character at a time because the app was fully re-rendering on every keystroke and stealing focus.
- Verification:
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - Text entry is now stable, but the web shell still depends on a full route render model, so future input-heavy screens should avoid whole-page renders on every `input` event.

## 2026-03-18 - emulator-auth-clarity
- Summary: Confirmed the local web stack is using the Firebase Auth emulator, verified account creation works there, and updated the browser auth error copy so missing local accounts are explained as “create an account first” instead of a vague sign-in failure.
- Verification:
  - `curl -s -X POST 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-deskpilot-api-key' -H 'Content-Type: application/json' --data '{\"email\":\"deskpilot-local-check@example.com\",\"password\":\"deskpilot123\",\"returnSecureToken\":true}'`
  - `npm --prefix deskpilot/apps/web run build`
  - `npm --prefix deskpilot/apps/web run test`
- Risks:
  - This improves clarity, but the local environment still behaves like a separate auth world until we intentionally point the browser at a non-emulator Firebase project.

## 2026-03-18 - web-remote-control-session-start
- Summary: Closed a verified product gap on the live browser control screen by letting the web app start its own persisted remote-control session, reuse an existing live session for the same device, and keep a plain-English waiting or retry state visible while the session record catches up.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run build`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run test`
- Risks:
  - The browser can now request remote control directly, but the linked desktop host still needs to be signed in and ready before the live control surface can fully attach.

## 2026-03-18 - web-runtime-config-repair
- Summary: Repaired the local browser runtime after a null-key `runtime-config.js` build by regenerating the web dist with the explicit Firebase emulator and signaling env, so the served browser app can create its Firebase client again.
- Verification:
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_USE_FIREBASE_EMULATOR=true DESKPILOT_AUTH_EMULATOR_HOST=127.0.0.1:9099 DESKPILOT_FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 DESKPILOT_STORAGE_EMULATOR_HOST=127.0.0.1:9199 DESKPILOT_SIGNALING_ORIGIN=http://127.0.0.1:8787 npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run build`
  - `curl -s http://127.0.0.1:4173/runtime-config.js`
- Risks:
  - A plain web rebuild without the same env can still regenerate a null-key runtime config until the local build path is tightened further.

## 2026-03-18 - signaling-browser-cors
- Summary: Fixed the live browser remote-control session-start path by adding CORS and `OPTIONS` handling to the signaling HTTP server, then restarted the local signaling process with Firestore emulator env so `/sessions/join` can both reach the service from the browser and persist session state into the synced account model.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/services/signaling run test`
  - `curl -i -s -X OPTIONS http://127.0.0.1:8787/sessions/join -H 'Origin: http://127.0.0.1:4173' -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: authorization,content-type'`
  - `curl -i -s -X POST http://127.0.0.1:8787/sessions/join -H 'Authorization: Bearer acct-local-test' -H 'Content-Type: application/json' --data '{\"accountId\":\"acct-local-test\",\"deviceId\":\"device-local-test\",\"sessionId\":\"session-local-test\",\"mode\":\"remote_control\"}'`
- Risks:
  - The local browser can now reach signaling directly, but the host still needs to be signed in and ready for the remote-control screen to advance from “starting” into a live attached session.

## 2026-03-18 - mac-desktop-auth-mode-fix
- Summary: Fixed a verified product bug in the Mac desktop shell where the auth screen still looked like account creation even when the user needed to log in. The auth view now defaults to a real login mode, exposes explicit `Log in` and `Create account` switching, and only shows display-name plus confirm-password fields in sign-up mode.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run test`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run build`
- Risks:
  - This fixes the desktop auth presentation bug, but the end-to-end remote-control check still depends on one successful sign-in in the new dedicated DeskPilot desktop profile so the host can reattach to the browser-created session.

## 2026-03-18 - browser-remote-transport-thrash-fix
- Summary: Fixed a live browser remote-control bug where the viewer could reconnect too early while the previous websocket was still closing, which produced noisy `WebSocket is closed before the connection is established` errors and extra transport churn. The browser now treats `CLOSING` as an in-flight viewer socket and only schedules an immediate reconnect from the error handler once the socket is fully closed. The generated document head now also includes the modern `mobile-web-app-capable` meta tag alongside the Apple-specific one.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run build`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run test`
- Risks:
  - This should remove browser-side transport thrash, but if the live session still falls back or reconnects repeatedly after refresh, the next issue is likely deeper in host-side WebRTC negotiation rather than the viewer socket lifecycle.

## 2026-03-18 - hosting-live-phone-build
- Summary: Prepared a non-emulator Firebase Hosting build for real phone access by using the live Firebase web app config for `deskpilot-1fad9` and removing the old production fallback that hardcoded `http://127.0.0.1:8787` as the signaling origin. Deployed the resulting web bundle to the default Hosting site `https://deskpilot-1fad9.web.app`.
- Verification:
  - `firebase apps:sdkconfig WEB 1:192578940522:web:a6f0514b48384848712413 --project deskpilot-1fad9`
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_FIREBASE_API_KEY=AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk DESKPILOT_FIREBASE_APP_ID=1:192578940522:web:a6f0514b48384848712413 DESKPILOT_FIREBASE_AUTH_DOMAIN=deskpilot-1fad9.firebaseapp.com DESKPILOT_FIREBASE_STORAGE_BUCKET=deskpilot-1fad9.firebasestorage.app DESKPILOT_FIREBASE_MESSAGING_SENDER_ID=192578940522 DESKPILOT_USE_FIREBASE_EMULATOR=false npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run build`
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_FIREBASE_API_KEY=AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk DESKPILOT_FIREBASE_APP_ID=1:192578940522:web:a6f0514b48384848712413 DESKPILOT_FIREBASE_AUTH_DOMAIN=deskpilot-1fad9.firebaseapp.com DESKPILOT_FIREBASE_STORAGE_BUCKET=deskpilot-1fad9.firebasestorage.app DESKPILOT_FIREBASE_MESSAGING_SENDER_ID=192578940522 DESKPILOT_USE_FIREBASE_EMULATOR=false npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot run hosting:check`
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_FIREBASE_API_KEY=AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk DESKPILOT_FIREBASE_APP_ID=1:192578940522:web:a6f0514b48384848712413 DESKPILOT_FIREBASE_AUTH_DOMAIN=deskpilot-1fad9.firebaseapp.com DESKPILOT_FIREBASE_STORAGE_BUCKET=deskpilot-1fad9.firebasestorage.app DESKPILOT_FIREBASE_MESSAGING_SENDER_ID=192578940522 DESKPILOT_USE_FIREBASE_EMULATOR=false firebase --config /Users/angelonartey/Desktop/codex-remote/firebase.json deploy --only hosting --project deskpilot-1fad9`
- Risks:
  - The public web app is now phone-usable for the hosted browser experience, but the repo still does not include a deployed public signaling service, so remote-control session start and live transport will remain limited until a public signaling endpoint is stood up and passed in as `DESKPILOT_SIGNALING_ORIGIN`.

## 2026-03-18 - production-auth-and-signaling-deploy
- Summary: Fixed hosted phone sign-in by deploying the current Firestore rules, indexes, and Storage rules to `deskpilot-1fad9`, which removed the live `permission-denied` failure on `/accounts/{uid}` and `/accounts/{uid}/settings/app` during browser bootstrap. Added a minimal Cloud Run Docker deployment for the existing signaling websocket service, deployed it publicly at `https://deskpilot-signaling-192578940522.us-central1.run.app`, rebuilt the hosted browser with that signaling origin, and redeployed Firebase Hosting so the phone build no longer points at localhost for remote-control transport.
- Verification:
  - `firebase --config /Users/angelonartey/Desktop/codex-remote/firebase.json deploy --only firestore:rules,firestore:indexes,storage --project deskpilot-1fad9`
  - `node --input-type=module` live auth/bootstrap check from `/Users/angelonartey/Desktop/codex-remote/deskpilot` against the production Firebase project
  - `gcloud run deploy deskpilot-signaling --project deskpilot-1fad9 --region us-central1 --source /Users/angelonartey/Desktop/codex-remote/deskpilot --allow-unauthenticated --set-env-vars DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9,HOST=0.0.0.0`
  - `curl -s https://deskpilot-signaling-192578940522.us-central1.run.app/health`
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_FIREBASE_API_KEY=AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk DESKPILOT_FIREBASE_APP_ID=1:192578940522:web:a6f0514b48384848712413 DESKPILOT_FIREBASE_AUTH_DOMAIN=deskpilot-1fad9.firebaseapp.com DESKPILOT_FIREBASE_STORAGE_BUCKET=deskpilot-1fad9.firebasestorage.app DESKPILOT_FIREBASE_MESSAGING_SENDER_ID=192578940522 DESKPILOT_USE_FIREBASE_EMULATOR=false DESKPILOT_SIGNALING_ORIGIN=https://deskpilot-signaling-192578940522.us-central1.run.app firebase --config /Users/angelonartey/Desktop/codex-remote/firebase.json deploy --only hosting --project deskpilot-1fad9`
  - `curl -s https://deskpilot-1fad9.web.app/runtime-config.js`
- Risks:
  - The hosted browser and public signaling service are now live, but real remote-control still depends on a host device signing into the production DeskPilot account and staying connected to the same public signaling origin.

## 2026-03-18 - public-signaling-and-live-host-alignment
- Summary: Deployed the signaling service to Cloud Run at `https://deskpilot-signaling-192578940522.us-central1.run.app`, rebuilt Hosting with that public signaling origin, redeployed `https://deskpilot-1fad9.web.app`, and relaunched the Mac desktop app against the same live Firebase project plus public signaling URL. This removes the earlier split-brain state where the phone build was on production while the host and signaling path were still local-only.
- Verification:
  - `curl -s https://deskpilot-signaling-192578940522.us-central1.run.app/health`
  - `curl -s https://deskpilot-1fad9.web.app/runtime-config.js`
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_FIREBASE_API_KEY=AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk DESKPILOT_FIREBASE_APP_ID=1:192578940522:web:a6f0514b48384848712413 DESKPILOT_FIREBASE_AUTH_DOMAIN=deskpilot-1fad9.firebaseapp.com DESKPILOT_FIREBASE_STORAGE_BUCKET=deskpilot-1fad9.firebasestorage.app DESKPILOT_FIREBASE_MESSAGING_SENDER_ID=192578940522 DESKPILOT_USE_FIREBASE_EMULATOR=false DESKPILOT_SIGNALING_ORIGIN=https://deskpilot-signaling-192578940522.us-central1.run.app firebase --config /Users/angelonartey/Desktop/codex-remote/firebase.json deploy --only hosting --project deskpilot-1fad9`
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_FIREBASE_API_KEY=AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk DESKPILOT_FIREBASE_APP_ID=1:192578940522:web:a6f0514b48384848712413 DESKPILOT_FIREBASE_AUTH_DOMAIN=deskpilot-1fad9.firebaseapp.com DESKPILOT_FIREBASE_STORAGE_BUCKET=deskpilot-1fad9.firebasestorage.app DESKPILOT_FIREBASE_MESSAGING_SENDER_ID=192578940522 DESKPILOT_USE_FIREBASE_EMULATOR=false DESKPILOT_SIGNALING_ORIGIN=https://deskpilot-signaling-192578940522.us-central1.run.app npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run app`
- Risks:
  - The public stack is now aligned, but production sign-in still requires a real Firebase Auth account in the live project. Accounts created in the local emulator do not carry over automatically, so users need to create or reset a live account before the phone and Mac app can share the same production identity.

## 2026-03-18 - production-sync-timestamp-normalization
- Summary: Fixed a real production account-sync failure affecting `angelonartey@hotmail.com`. Older live account documents were mixing ISO strings with Firestore `Timestamp` objects, and `packages/sync-engine` was sorting those raw values with `localeCompare()`. The sync layer now normalizes Firestore timestamp objects, `_seconds/_nanoseconds` records, and `Date` values into ISO strings before building account summaries, which removes the generic `Sync needs another try` banner for mixed-format accounts in both web and desktop.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/packages/sync-engine run test`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/packages/sync-engine run build`
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_FIREBASE_API_KEY=AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk DESKPILOT_FIREBASE_APP_ID=1:192578940522:web:a6f0514b48384848712413 DESKPILOT_FIREBASE_AUTH_DOMAIN=deskpilot-1fad9.firebaseapp.com DESKPILOT_FIREBASE_STORAGE_BUCKET=deskpilot-1fad9.firebasestorage.app DESKPILOT_FIREBASE_MESSAGING_SENDER_ID=192578940522 DESKPILOT_USE_FIREBASE_EMULATOR=false DESKPILOT_SIGNALING_ORIGIN=https://deskpilot-signaling-192578940522.us-central1.run.app npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run build`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run build`
- Risks:
  - This makes mixed-format production records readable, but it does not yet migrate older Firestore documents to one canonical timestamp format at rest.

## 2026-03-18 - stale-remote-device-selection-fix
- Summary: Fixed a real live remote-control regression where the browser could start or keep showing a session for an old `online` Mac device record after the real host had relaunched under a fresh device id. The web runtime now treats heartbeat age as part of browser-side readiness, prefers the freshest active host for prompt and remote-control entry, and ignores stale active remote-control sessions when the host is disconnected and the backing device heartbeat is old.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run test`
  - `DESKPILOT_FIREBASE_PROJECT_ID=deskpilot-1fad9 DESKPILOT_FIREBASE_API_KEY=AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk DESKPILOT_FIREBASE_APP_ID=1:192578940522:web:a6f0514b48384848712413 DESKPILOT_FIREBASE_AUTH_DOMAIN=deskpilot-1fad9.firebaseapp.com DESKPILOT_FIREBASE_STORAGE_BUCKET=deskpilot-1fad9.firebasestorage.app DESKPILOT_FIREBASE_MESSAGING_SENDER_ID=192578940522 DESKPILOT_USE_FIREBASE_EMULATOR=false DESKPILOT_SIGNALING_ORIGIN=https://deskpilot-signaling-192578940522.us-central1.run.app npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run build`
  - direct Firestore inspection of `angelonartey@hotmail.com` showing the stale device `mac-f0b825e5-6cbc-489d-a02c-2ae63a7ad085`, the fresh device `mac-56fa1941-49c9-41e3-95f3-452f1701cbdd`, and the stale active session pinned to the older device id
- Risks:
  - This fixes browser-side target selection and stale-session surfacing, but it does not yet automatically delete duplicate old device docs from the production account.

## 2026-03-18 - mac-stable-device-id-fallback
- Summary: Fixed a desktop-shell persistence issue that could mint a new Mac `deviceId` whenever the Electron renderer storage reset. The Mac app now keeps its host id in a file-backed fallback at `~/Library/Application Support/DeskPilot/desktop-mac/runtime/device-id.txt`, so one physical Mac keeps a stable DeskPilot host identity across renderer storage hiccups and relaunches.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run test`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run build`
- Risks:
  - Existing duplicate production device docs are still present until they are cleaned up, but new Mac app relaunches should stop creating fresh duplicates from renderer storage loss alone.

## 2026-03-18 - mac-reconnect-stream-promotion
- Summary: Fixed a real production remote-control stall where the Mac host could reconnect transport and keep `transportHostConnected: true`, but its stream state stayed `reconnecting`, which caused persisted session state to remain `paused/recovering` with no fresh frame timestamps. The Mac transport runtime now promotes the live session back through `resume()` as soon as `transport_ready` or `transport_status` confirms the host transport is live again, and the signaling service no longer forces the whole session back to `reconnecting` when transport is already live and host-connected.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run test`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/services/signaling run test`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run build`
- Risks:
  - This closes the “permanent recovering” state loop, but it does not yet guarantee the first fresh frame arrives on every real network path; if capture permissions or the underlying frame pipeline fail, the session can still truthfully remain in a waiting-for-frame state.

## 2026-03-18 - mac-background-heartbeat-throttling-fix
- Summary: Fixed a real productization bug behind the hosted phone message “Remote control is not ready.” The Mac desktop app kept its device presence heartbeat in the Electron renderer, but the product window is intentionally hidden to the background when closed. With default renderer background throttling still enabled, that heartbeat could stall long enough for the live browser to mark the Mac stale. The Mac product window now disables Electron background throttling so the signed-in host heartbeat keeps running while DeskPilot stays hidden.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run build`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run test`
- Risks:
  - This keeps the existing renderer heartbeat alive in the background, but it still relies on the renderer process rather than a dedicated main-process presence service. If future background behavior stays flaky on specific Macs, the next step should be a main-process heartbeat backup instead of widening browser-side stale thresholds.

## 2026-03-18 - mac-main-process-presence-backup
- Summary: Added that main-process heartbeat backup. The Mac Electron shell now mirrors its owner-scoped device presence from `electron-main.js` with admin Firestore using the same signed-in account, device id, and current session id the renderer already shares for the host runtime. This keeps the phone/browser product from losing the Mac as a ready device when the hidden renderer heartbeat becomes unreliable.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run build`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/desktop-mac run test`
- Risks:
  - This is intentionally a backup presence writer, not a full main-process auth migration. The renderer still owns the user-facing product shell, so if sign-in state and main-process target state ever diverge, the next cleanup should unify those responsibilities more explicitly.

## 2026-03-18 - hosted-build-production-runtime-default
- Summary: Fixed a deployment bug that could silently push localhost emulator config to the live phone site. Firebase Hosting predeploy runs `apps/web/scripts/build.mjs` without the manual env overrides used in local release commands, and the build script was defaulting to emulator auth/firestore/storage/signaling values whenever those env keys were missing. The web build now falls back to the real `deskpilot-1fad9` production Firebase web config and the public signaling URL unless emulator mode is explicitly requested.
- Verification:
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run build`
  - `cat /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web/dist/runtime-config.js`
  - `npm --prefix /Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web run test`
- Risks:
  - This makes production the default build target when no env overrides are present. Local emulator testing should continue to set the emulator env explicitly so the web build does not point at production by accident.
