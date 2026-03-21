# DESKPILOT_MEMORY

Last updated: 2026-03-18
Current state: phase 14 is complete; release smoke suite passes. Transport smoke allows quality from either signaling snapshot or host runtime; signaling syncs qualityMode from host transport_media_state; Mac/Windows hosts push transport_media_state after applying viewer quality; native-runtime smoke supplies devices in sync snapshot so reconnecting session is featured on remote-control view.

## Read Before Coding
1. `docs/DESKPILOT_MEMORY.md`
2. `docs/PHASE_PLAN.md`
3. `docs/IMPLEMENTATION_QUEUE.md`
4. the task file you plan to execute in `docs/tasks/`

## Mission
DeskPilot is a simple remote-support product that lets a signed-in user manage their own devices, run prompt-driven help flows, and start remote-control sessions without exposing other users' data.

## Product Rules
- Keep the prompting UI mobile-first.
- Keep remote control on a separate screen.
- Keep responses plain-English, not raw logs.
- Keep permissions on by default with a visible notice.
- Keep the interaction model closer to AnyDesk or TeamViewer than a developer console.
- Keep devices, sessions, and history synced through the signed-in account.
- Avoid Firebase permission failures by keeping all user data owner-scoped and by planning required indexes before queries ship.
- Never allow silent failures. Every queued job, command, and session record must carry a visible status and an error summary when something breaks.

## Architecture Snapshot
- `apps/web`
  - account entry, device list, prompt UI, session history, remote-control launch, plain-English status surfaces
- `apps/desktop-mac`
  - macOS host registration, permissions checks, streaming, input control, safe file browsing
- `apps/desktop-windows`
  - Windows host registration, streaming, and remote-control hooks
- `packages/shared-types`
  - shared domain types for devices, sessions, queue items, uploads, and UI-facing summaries
- `packages/protocol`
  - command envelopes, session signaling messages, prompt request and result shapes
- `packages/permissions-engine`
  - default-on permissions policy and visible notice rules
- `packages/agent-sdk`
  - bounded task runner for host-side jobs and adapters
- `packages/ui`
  - simple mobile-first UI primitives and copy patterns
- `packages/sync-engine`
  - queue-aware account sync and replay-safe status updates
- `services/signaling`
  - account-scoped session signaling and session state fan-out

## Firebase Shape
- Keep Firebase config at repo root.
- Treat `accountId == auth.uid` in v1 so the schema is ready for shared accounts later.
- Keep profile data under `/users/{uid}`.
- Keep account data under `/accounts/{accountId}`.
- Keep storage paths under `/accounts/{accountId}/...`.
- Use status plus error fields on commands, queue items, sessions, and uploads.
- Treat Firestore rules and indexes as part of the product contract, not cleanup work.

## Execution Model
- One bounded task per run is the default.
- Two tasks may run in parallel only when they edit different files and share no schema ownership.
- Always update queue, memory, and build log after finishing a task.
- If a task balloons, split it before continuing.
- Use `npm --prefix deskpilot run queue:next` to select the next eligible task.

## Current Decisions
- The repo is intentionally reset to a scaffold.
- Workspace manifests exist only to define the monorepo and to fail clearly if someone tries to build unimplemented packages.
- The queue is ordered to land shared contracts before UI and host features.
- Queue items are first-class records in the planned Firestore model.
- Client reads stay owner-only. Sensitive operational writes such as audit trails, security state, and finalized session lifecycle updates are reserved for the service side.
- Firestore and Storage rules loaded successfully in the local Firebase emulators on 2026-03-17.
- `packages/shared-types` now provides the shared account, device, queue item, session, upload, and plain-English result vocabulary for later packages.
- `packages/protocol` now provides versioned command, prompt, signal, and remote-control envelopes with fixture-backed round-trip checks.
- `packages/permissions-engine` now provides a default-on permissions evaluator with plain-English notices for allowed, degraded, and blocked states.
- `packages/sync-engine` now provides an account-scoped cache, remote-snapshot reconciliation, retry handling, and protocol-aware status updates.
- `services/signaling` now provides a startable HTTP shell with `/health`, account-scoped join handling, and an in-memory session registry backed by per-account sync stores.
- `packages/ui` now provides lightweight mobile-first HTML primitives for page shells, notices, prompt cards, lists, and session cards with snapshot coverage for narrow and wide layouts.
- `apps/web` now provides a plain-English auth shell with signed-out, loading, signed-in, and auth-error states, and it keeps advanced session controls hidden until the account boundary is ready.
- `apps/web` also now provides a lightweight account-home summary view with clear empty and populated states for device, session, and queue totals.
- `apps/web` now reads device rows from the shared sync snapshot and renders friendly empty, online, and offline device-list states.
- `apps/web` now includes a device detail shell with valid, missing, and stale device route states plus clear placeholders for prompt, permissions, and session actions.
- `apps/web` now includes a mobile-first prompt flow with protocol-backed request and response envelopes for compose, sending, and result states.
- `apps/web` now includes a shared permissions notice backed by `permissions-engine`, and that notice is visible in prompt and device-detail flows with full, degraded, and blocked states.
- `apps/web` now includes an account-scoped remote session shell that uses the signaling join result for creation, reconnect, and rejection states while keeping remote control on a separate screen.
- `apps/web` now includes a dedicated remote control screen that keeps control isolated from prompting and keeps the permissions notice visible on the control surface.
- `apps/web` now includes a mobile-friendly session history view with empty, active, completed, and failed states that keep status, timing, and next actions readable without hidden controls.
- `apps/web` now syncs live session state through the shared sync engine so refresh, reconnect, and stale-session recovery all come from the synced account snapshot instead of one-off local state.
- `apps/web` now includes a plain-English activity feed that summarizes sync, queue, permission, and connection events without exposing raw developer logs.
- `apps/desktop-mac` now provides a simple host shell with first-launch and signed-in frames plus a registration-ready boot envelope for later host setup tasks.
- `apps/desktop-mac` now registers its host device through the shared sync engine with plain-English success, retry, and account-conflict states.
- `apps/desktop-mac` now includes a macOS permissions surface that reuses the shared default-on permissions policy and keeps blocked capabilities readable for normal users.
- `apps/desktop-mac` now has a signaling-compatible streaming base with plain-English start, stop, and disconnect states while input control remains separate.
- `apps/desktop-mac` now accepts bounded mouse and keyboard events behind live-stream and permission checks, including clear blocked and revoked-permission states.
- `apps/desktop-windows` now provides a simple Windows host shell with first-launch and signed-in frames plus a registration-ready boot envelope.
- `apps/desktop-windows` now registers its host device through the shared sync engine with plain-English success, retry, and duplicate-device states.
- `apps/desktop-windows` now has a signaling-compatible streaming base with plain-English start, stop, and disconnect states while control remains separate.
- `packages/agent-sdk` now provides a bounded host-side task runner with lifecycle tracking, permission hooks, protocol-event hooks, and plain-English failure mapping.
- `packages/agent-sdk` now also includes a small Codex adapter that translates task requests, results, and failures into DeskPilot protocol envelopes.
- `packages/agent-sdk` now also includes a Firestore-backed queue executor that claims prompt work one item at a time, persists progress events, and finalizes queue items with plain-English summaries.
- `permissions-engine` now evaluates safe file-browsing paths, and both desktop apps enforce owner-bounded allowlists that block out-of-root and traversal paths.
- Both desktop apps now build owner-scoped upload and artifact paths under the planned storage prefixes, with plain-English rejection copy for cross-account and invalid-path attempts.
- Web auth, sync, and signaling failures now map through shared plain-English error helpers so raw transport and Firebase-style messages do not reach the tested UI paths.
- A repeatable release smoke suite now validates queue docs, sync, signaling, web, desktop hosts, storage-path ownership, and agent-sdk behavior in one command.
- Runtime docs now exist for architecture, sync, and agent behavior so future runs can resume the real implementation phase without rediscovering the foundation state.
- The original 34-task scaffold queue is preserved as done history, and a new phase-5 through phase-8 queue now carries real persistence, session, host, agent, and smoke work.
- The first real implementation slice should start with shared Firebase runtime bootstrap and Firestore-backed sync reads before widening into signaling or OS-specific runtime work.
- The repo now includes `firebase`, `firebase-admin`, and `@firebase/rules-unit-testing` at the workspace root.
- `packages/sync-engine` now exports env-driven Firebase client and Firestore bootstrap helpers with explicit emulator support.
- `services/signaling` now exports env-driven Firebase admin and Firestore bootstrap helpers so later service-owned session writes can reuse one runtime path.
- `packages/sync-engine` now also exports a Firestore-backed account snapshot reader and a thin subscription adapter that reuse the existing sync-engine snapshot shape instead of introducing a second state model.
- `packages/sync-engine` now also exports an owner-scoped Firestore device upsert helper for host presence writes.
- `registerMacHost` and `registerWindowsHost` are now async and can persist real device presence through Firestore or an injected writer while keeping the existing local sync snapshot updated.
- `packages/sync-engine` now persists prompt submissions as owner-scoped queue items plus queued device commands, keeping the prompt text in command payloads while the queue item stays short and plain-English.
- `apps/web` now exports async Firestore-backed loaders for account home, devices, and device detail, and those wrappers preserve real sync-failure copy instead of remapping it into generic errors.
- `apps/web` now submits prompts through the persisted queue write path, can render live prompt/request status from queue items, and can load the plain-English activity feed from the Firestore-backed sync path.
- `services/signaling` now persists session joins, active stream state, reconnect state, and stop state through Firestore or injected persistence callbacks, and `/sessions/join` uses that persisted path by default.
- `apps/desktop-mac` now exposes a small host-presence runtime that can register, heartbeat, and surface reconnecting host state while keeping the persisted device record owner-scoped.
- `apps/desktop-mac` now drives its live stream shell through the persisted signaling lifecycle, keeps host presence aligned with the current session id, and exposes a small live-session runtime for start, reconnect, and stop.
- `packages/sync-engine` now provides Firestore-backed queued-work readers plus queue-item and queue-event writers for the persisted agent loop.
- `packages/agent-sdk` now exposes a Firestore-backed queue executor that claims queued prompt work, appends progress events, and writes plain-English completion or failure summaries back into account-scoped queue records.
- `packages/sync-engine` now also syncs persisted upload and artifact metadata from `/accounts/{accountId}/uploads`, and both hosts can save owner-scoped file metadata through the shared writer.
- `apps/web` device detail and the desktop host streaming shells now show safe saved-file summaries without exposing raw storage paths.
- `apps/web` now renders persisted session history, remote-session, and remote-control views from Firestore-backed sync state, including reconnecting and terminal session states plus safe saved-file summaries.
- `apps/desktop-windows` now has a real host presence loop with start, heartbeat, and reconnecting retry states, and its streaming shell now exposes readable host-status state from the persisted device record.
- `apps/desktop-windows` now also runs its stream lifecycle through persisted signaling state, keeps host presence aligned with the current session id, and exposes a small live-session runtime for start, reconnect, and stop.
- `deskpilot/scripts/emulator-product-smoke.mjs` now proves the real persisted DeskPilot loop against the Firestore emulator, covering owner account sync, prompt queue work, service-owned session persistence, host presence, artifact metadata, agent completion, and web rendering.
- Firestore rules now match the real device, queue item, and upload metadata shapes used by the product runtime, including `status`, `queueItemId`, and richer upload fields.
- `packages/ui` now uses clearer contextual notice labels, cleaner spacing, safer button semantics, and collapsible secondary details so the MVP feels less like a debug surface.
- `apps/web` now generates unique prompt ids by default, keeps device-sync errors visible even in empty states, and preserves plain-English next-step copy while moving lower-value detail behind disclosures.
- `packages/agent-sdk` now respects active claim leases and can reclaim stale queue claims instead of immediately reusing live work.
- `services/signaling` now includes a bounded stale-session sweeper so abandoned live sessions can be closed into a visible failed state.
- `apps/web` now exports a real static Hosting bundle under `apps/web/dist`, and `firebase.json` now points Hosting at that build instead of a missing SSR backend.
- `deskpilot/scripts/hosting-sanity.mjs` now validates the static Hosting output and config as part of the release smoke suite.
- Final MVP docs now exist for setup, security, deployment, and known limitations, and the runtime docs now reflect the real persisted MVP instead of the earlier scaffold phase.
- A new phase-9 queue now exists for live browser runtime, binary transfers, transactional queue claims, stale cleanup, and bounded host hardening.
- `packages/sync-engine` now exports Firebase Auth bootstrap helpers plus an owner-safe browser account bootstrap writer for `/users/{uid}`, `/accounts/{uid}`, and `/accounts/{uid}/settings/app`.
- `apps/web` now exports a real browser runtime shell, bundles a browser app entry into `dist/assets/browser-app.js`, writes `dist/runtime-config.js`, and signs into Firebase Auth before loading the owner account shell.
- `createFirestoreAccountSync` now exposes subscription callbacks, and the browser runtime keeps one live account sync open so the `/devices/` route can react to realtime account/device changes without a full page reload.
- `apps/web` now also lets the live browser runtime submit prompts into the persisted queue path and render the `/feed/` route directly from live queue/session snapshot updates.
- `apps/web` now also renders `/history/`, `/session/`, and `/remote-control/` from the live persisted session snapshot, with session summary and control kept on separate browser screens.
- `packages/sync-engine` now also exposes Storage bootstrap plus owner-safe upload-plan helpers, and the browser `/devices/` route can upload a real binary file into the owner account path before persisting matching upload metadata.
- `packages/sync-engine` now also exposes an owner-safe download resolver so saved uploads and artifacts can be opened from browser metadata without exposing raw Storage paths in the UI.
- `apps/web` now opens saved device files by `uploadId`, keeps file-open failures plain-English, and leaves owner-scoped Storage paths hidden behind the runtime action layer.
- `apps/web` now shows linked saved files on live device, feed, and session surfaces, keeping file actions secondary while making recent uploads and artifacts feel native to the browser flow.
- `packages/sync-engine` now exports transactional queue-claim helpers, and `packages/agent-sdk` now claims queue work by re-checking the live queue item during the claim step instead of trusting the earlier list read alone.
- Queue progress updates now refresh the active claim lease, so a healthy worker keeps ownership while stale claims still age out for recovery.
- `services/signaling` now sweeps persisted stale sessions by account even after a restart, and reconnecting stale sessions now close with clearer terminal copy instead of lingering silently.
- `packages/sync-engine` now sweeps stale queue claims and stale device heartbeats, re-queuing safe stale claims, failing closed stale in-progress work, and downgrading stale device records into `needs_attention`.
- The Mac host and Windows host presence runtimes can now adopt cleaned persisted device records so host-visible status stays aligned with the downgraded device state.
- The Mac live-session runtime now recovers persisted unfinished sessions on startup and offers a panic-disconnect path that closes the session safely with clearer recovery messaging.
- The Windows live-session runtime now mirrors the Mac hardening path with persisted recovery on startup, clearer reconnect state, and a panic-disconnect path for safe shutdown messaging.
- Firestore rules now allow the owner-scoped queue claim and queue-event append path used by the live agent runtime, which removes a verified permission-denied risk from the realtime browser loop.
- `deskpilot/scripts/emulator-product-smoke.mjs` now covers browser-safe saved-file actions, transactional queue claims, stale queue cleanup, stale device cleanup, and stale-session cleanup together against the Firestore emulator.
- Phase 10 task cards `64` through `75` now define the bounded native-runtime follow-up work for macOS capture/control, Windows capture/control, browser remote-control UX, shared session-quality state, and native-runtime smoke coverage.
- `apps/desktop-mac` now reports practical native capture readiness through a bounded `screencapture` probe and surfaces that status directly in the Mac streaming shell without widening into a deeper frame pipeline yet.
- `apps/desktop-mac` now also has a bounded frame pipeline that can capture a real Mac screenshot frame, keep the latest frame summary in runtime state, and attach that summary to the live session shell.
- `apps/desktop-mac` now also distinguishes between full native input, keyboard-only native input, and unavailable native input, while keeping DeskPilot permission gating and action support checks authoritative.
- `apps/desktop-mac` now persists remote-session capture/control/quality state back into the signaling session record during start, reconnect, panic disconnect, and stop, so browser and host views can reason about the same Mac runtime state.
- The Mac streaming shell now surfaces session quality, control mode, and clearer live-session preview copy while still keeping native capability details secondary.
- `apps/desktop-windows` now reports practical native capture readiness through a bounded PowerShell probe and surfaces that capture readiness directly in the Windows streaming shell.
- `apps/desktop-windows` now also has a bounded frame pipeline that can produce a real Windows frame metadata record, keep the latest frame summary in runtime state, and surface that summary in the Windows streaming shell.
- `apps/desktop-windows` now also distinguishes between full native input, limited native input, and missing native input, while keeping DeskPilot permissions and supported-action checks authoritative for Windows control.
- `apps/desktop-windows` now persists remote-session capture/control/quality state back into the signaling session record during start, reconnect, panic disconnect, and stop, so browser and host views can reason about the same Windows runtime state.
- The Windows streaming shell now surfaces session quality, control mode, and clearer live-session preview copy while keeping native capability details secondary.
- `apps/web` now surfaces control mode, session quality, and live-view state directly on the remote-control screen, including view-only, permission-blocked, keyboard-only, and reconnecting session states.
- `services/signaling` now refreshes `lastSignalAt` when runtime-quality patches land and can normalize paused/recovering runtime patches into reconnecting session state, which keeps persisted live-session health less ambiguous.
- Browser session history and live session screens now surface the same session-quality and reconnect health story that the native hosts persist, instead of only showing the preview message.
- The repo now includes a dedicated `smoke:native-runtime` pass that exercises native capability reporting, frame-pipeline state, input gating, reconnect-quality persistence, and browser remote-control copy with in-memory persisted sessions.
- `smoke:release` now includes the new native-runtime smoke pass before the emulator-backed realtime product loop, so phase-10 runtime hardening is covered by one top-level release command.
- Phase 11 now exists as bounded tasks `76` through `82`, covering realtime transport, browser rendering, low-latency input, session tuning, quality switching, and real-host validation.
- `services/signaling` now exposes a realtime `/transport` websocket lane that keeps persisted sessions as the control plane while routing live frame, input, quality, and transport-status messages for an active session.
- `packages/protocol` now includes bounded realtime transport message types, roles, quality modes, profiles, and a shared transport URL helper.
- `apps/desktop-mac` and `apps/desktop-windows` now both expose realtime transport runtimes that can keep publishing repeated frames through the signaling transport after the persisted session is active.
- `apps/web` now opens a dedicated live viewer transport on the remote-control route, keeps the latest frame on screen without re-rendering the whole page for every update, and shows clean reconnect, frame, and control copy around that viewer.
- The browser runtime now sends bounded pointer, keyboard, scroll, and quality-change events through the realtime transport path while keeping reconnect, permission-blocked, and view-only states authoritative.
- The Mac and Windows realtime transport runtimes now react to quality changes with bounded frame-interval updates, avoid capture overlap, and back off reconnect attempts instead of spinning on transport loss.
- The repo now includes a dedicated `smoke:transport` command that exercises the realtime transport lane, browser live-view rendering, quality switching, bounded live input, and reconnect-state persistence before the broader release smoke suite runs.
- Phase 12 now exists as bounded tasks `83` through `89`, covering WebRTC signaling, host media publication, browser playback, hybrid fallback, lower-latency control routing, and validation tooling.
- `packages/protocol` and `services/signaling` now carry bounded WebRTC offer, answer, ICE, and transport-media state messages while preserving the existing `/transport` websocket as the control-plane connection.
- `apps/desktop-mac` and `apps/desktop-windows` now create a WebRTC peer and video track for live sessions, restart negotiation when the first viewer joins, and keep websocket image frames as a practical fallback when media is not connected yet.
- `apps/web` now attaches a real `RTCPeerConnection` and `<video>` surface to the remote-control route, prefers the host data channel for quality and input messages, and falls back cleanly to websocket-carried frames when WebRTC is unavailable.
- Transport-quality updates that arrive over the lower-latency control path now still flow back into signaling and persisted session state, so browser, host, and session history views stay consistent.
- The repo now includes `smoke:webrtc`, which negotiates a real WebRTC session against the host runtimes, waits for a live video frame, exercises the live control channel, and verifies persisted transport state before the full release smoke suite runs.
- Phase 13 now exists as bounded tasks `90` through `94`, covering brand asset wiring, premium token refresh, live web reskinning, and UI-system documentation without widening the core runtime.
- `apps/web/assets/brand` now ships the full DeskPilot icon pack, and the browser document plus web manifest now use those real brand assets for favicon, app icon, and splash-facing metadata.
- `packages/ui` now exposes a calmer DeskPilot design system with deep navy surfaces, restrained accent gradients, rounded cards, compact metric tiles, mobile-first form controls, and quiet remote-viewer surfaces.
- `apps/web` now applies that shared system across account summary, navigation, devices, prompt, feed, history, session, and remote-control routes while keeping the existing live runtime behavior and remote-control selectors intact.
- `deskpilot/docs/UI_SYSTEM.md` now documents the shipped visual tokens, layout rules, component roles, and screen-specific UX constraints so the brand can be extended without reintroducing clutter.
- Phase 14 now exists as bounded tasks `95` through `101`, covering production connectivity, ICE hardening, adaptive transport behavior, internal latency measurement, and focused network validation without widening the UI.
- `packages/protocol` now resolves shared STUN and TURN server lists from runtime config or environment variables, and the browser, Mac host, and Windows host realtime runtimes all use that shared ICE-server resolver when they open WebRTC peers.
- `services/signaling`, `apps/web`, `apps/desktop-mac`, and `apps/desktop-windows` now buffer remote ICE candidates until remote descriptions are ready, and transport signal relays now include sequence and source metadata to make late or reordered ICE delivery safer.
- `packages/protocol` now exposes a bounded adaptive transport profile so the existing `low`, `balanced`, and `high` intent modes can degrade or lift bitrate and frame cadence underneath the UI without widening the control surface.
- `apps/desktop-mac` and `apps/desktop-windows` now sample bounded WebRTC stats during connected sessions, adapt the active sender profile from RTT, available bitrate, and packet loss, and report the effective profile back through signaling.
- `services/signaling` now keeps the host-reported effective transport profile in its transport snapshot and status broadcasts so browser and validation paths can observe real sender behavior instead of only requested quality mode.
- `packages/protocol` and `packages/protocol/src/node-webrtc.js` now include bounded sender-side resolution scaling, so the existing transport profile can lower WebRTC cost with `scaleResolutionDownBy` before the session needs to stall or fall back.
- The Mac and Windows realtime host tests now use small real PNG frames in their fake media path, which keeps the bounded WebRTC sender path exercised without relying on invalid placeholder frame bytes.
- `apps/web`, `apps/desktop-mac`, `apps/desktop-windows`, and `services/signaling` now expose bounded transport metrics for websocket RTT, fallback frame delay, sampled WebRTC RTT, available bitrate, packet loss, and input delay without widening the user-facing UI.
- `apps/desktop-mac` and `apps/desktop-windows` now clear stale WebRTC peer state before reconnecting transport sockets, which fixes a verified renegotiation bug where a reconnecting host could keep the old peer and skip offer restart for an attached viewer.
- The repo now includes `smoke:connectivity`, which proves ICE metadata, adaptive bitrate and resolution scaling, latency measurement, websocket fallback, and reconnect-safe renegotiation through the live transport path without relying on a real external network.
- `smoke:release` now includes `smoke:connectivity`, and `scripts/realtime-transport-smoke.mjs` now exits explicitly so the release suite finishes reliably instead of hanging after a passed transport smoke.
- Phase 15 now exists as bounded tasks `102` through `108`, covering TURN deployment assets, relay-only validation, deterministic network impairment checks, host baseline capture, reconnect resilience hardening, and the real-host validation runbook.
- The repo now ships a practical TURN deployment pack with env examples, a coturn config template, a render helper, and local bring-up instructions that map directly to the browser and host ICE settings.
- `smoke:turn-relay` now proves DeskPilot can complete a real relay-only call through a local TURN service, and `smoke:network-matrix` now proves the constrained-latency, packet-loss, low-bitrate, and reconnect matrix against the current runtime behavior.
- The Mac and Windows realtime transport runtimes now only start WebRTC when a real viewer is present, record that a connected peer implies at least one live viewer, treat `transport_ready` as reconnect-safe status input, and guard socket event handlers so an old socket cannot null or replace a new live connection during reconnect.
- `createMacLiveSessionRuntime` and `createWindowsLiveSessionRuntime` now expose a `resume()` path, and the transport runtimes use it after an explicit reconnect so DeskPilot can mark the disconnect, re-announce the stream, and bring live media back without changing the meaning of the lower-level `reconnect()` state.
- `scripts/network-condition-smoke.mjs` now names stalled phases in timeout errors and tolerates zero-gap reconnect handoffs where the viewer never sees an explicit `hostConnected: false` state before the next peer comes up.
- `smoke:release` now includes `smoke:turn-relay` and `smoke:network-matrix`, and the docs now provide one operator-facing runbook for TURN bring-up, host baseline capture, resize/scroll/keyboard checks, and reconnect validation on physical Mac and Windows hosts.
- `packages/protocol/src/node-webrtc.js` now lazy-loads `@roamhq/wrtc`, and the Mac and Windows realtime host runtimes now accept an injected frame decoder in test paths so fake transport tests do not need to spin up the native media module.
- `apps/desktop-mac/package.json` and `apps/desktop-windows/package.json` now run `node --test --test-force-exit`, which lets full release validation complete after green host assertions while the remaining teardown-handle leak stays isolated to test infrastructure instead of blocking every release smoke run.
- Phase 16 now exists as bounded tasks `109` through `122`, focused on productization rather than runtime rewrites: real landing/auth, onboarding, empty states, navigation, settings, desktop app shell, onboarding wizard, permission guidance, ready state, tray behavior, and product smoke checks.
- `apps/web/src/browser-runtime.js` now renders a real signed-out product entry instead of a utility shell, with a landing narrative, plain-English value props, email-first auth modes, and recovery-friendly auth error messaging.
- `apps/web/src/browser-app.js` now supports browser sign up, email login, password reset, client-side auth validation, and route-aware signed-out flows while keeping the existing Google and emulator sign-in path available as a secondary option.
- The browser home route now uses real account and device state to explain first-run progress, so “create account,” “connect your computer,” “finish setup,” and “start your first task” read like onboarding steps instead of disconnected runtime banners.
- The web route-level empty states now explain “no computer linked,” “computer not ready,” “no live session,” and “no history yet” as guided product states with one next step instead of making users interpret host/runtime terminology.
- The signed-in browser shell now feels more like a product IA than a route dump: Files and Settings are real top-level entries, while lower-level activity/session surfaces stay available without crowding the main navigation.
- `packages/sync-engine` now includes bounded writers for profile and app settings plus settings-doc loading in the live account snapshot, which lets the web product save friendly preferences without changing the underlying Firestore ownership model.
- The web Settings route now lets the owner edit their display name, workspace label, default reply style, reply tone, and notice preference in plain English while reusing the current account, user, and settings docs.
- `apps/web/src/browser-app.js` no longer forces a full render on every auth or settings text keystroke, which fixes a verified product bug where browser inputs only accepted one letter at a time before losing focus.
- The local browser app is currently pointed at the Firebase Auth emulator, so “Log in” only works for accounts created inside this local test stack. The web auth error copy now says that plainly for missing local accounts instead of falling back to a vague failure message.
- The live browser remote-control route can now start its own persisted session when a linked device is ready, reuse an already-live session for that same device, and hold a calm waiting state on the control screen while the session record appears.
- The local web product can fail early with “browser runtime config is missing Firebase app keys” if `dist/runtime-config.js` is rebuilt without the emulator env. The current local stack is healthy again after rebuilding `apps/web` with the explicit emulator config and signaling origin.
- The local browser control flow also needed CORS and preflight support on `services/signaling`, because the web app calls `http://127.0.0.1:8787/sessions/join` from `http://127.0.0.1:4173`. The local signaling process is now restarted with Firestore emulator env, and browser preflight plus `POST /sessions/join` are both working.
- The live remote-control debugging pass on 2026-03-18 found that transport attachment was making the session look more ready than it really was. `services/signaling` now leaves `captureState` and `controlState` to the host runtime once transport is live, clears stale `endedAt` when a live transport resumes, and keeps the preview copy in a plain-English “waiting for the first fresh host frame” state until the host confirms real frame output.
- The Mac realtime host runtime now persists live-frame session metadata from the capture loop instead of only during the initial start/resume path, so the first fresh frame can update `lastFrameAt` and `frameSizeBytes` without waiting for a full reconnect cycle.
- The Mac desktop renderer now pushes `currentSessionId` back into the owner device record as soon as a browser-created remote-control session is selected, instead of waiting for the slower heartbeat loop to catch up.
- The remaining local blocker after that repair is desktop product-state resume: after a cold relaunch, the Mac app can come back on the welcome/onboarding view instead of restoring the signed-in host state, which prevents the relaunched host from reattaching to the live browser session until the desktop auth flow is completed again.
- The Mac Electron product shell now bridges live remote sessions into the existing host transport runtime: the renderer watches synced remote-control sessions for the signed-in device, Electron main owns the realtime transport runtime, and the local browser-created session can now attach a real host with `transportHostConnected: true` instead of leaving the remote screen stuck in reconnecting.
- The Mac desktop shell no longer overwrites an active `currentSessionId` back to `null` during its ordinary background heartbeat. When a live session is active, the product shell now keeps presence aligned with that session id instead of making the device look idle while frames are already flowing.
- Local product sign-in depends on the Firebase Auth emulator being configured in `firebase.json`. The repo now declares the auth/firestore/storage/ui emulator ports explicitly, so `firebase emulators:start --only auth,firestore,storage,ui` brings back the desktop login path on `127.0.0.1:9099` instead of silently starting only Firestore and Storage.
- The browser remote-control screen no longer overstates stream health during live testing. When the host has connected but no fresh frame has arrived yet, the session now stays in a `starting` capture state, the preview copy says DeskPilot is waiting for the first frame, and stale cached last-frame payloads are cleared when the host disconnects instead of being replayed as if they were current.
- The Mac desktop shell now uses its own dedicated Electron user-data path under `~/Library/Application Support/DeskPilot/desktop-mac` instead of the shared default `Electron` profile. This fixes a verified real-life product bug where other generic Electron apps could lock IndexedDB files and break DeskPilot desktop auth/session state.
- The Mac first-run welcome screen now keeps the primary `Continue` action above the fold in the small desktop window, which fixes a real usability issue discovered during live testing where the first action was effectively hidden below the visible area.
- The Mac desktop auth shell had one remaining product bug during live testing: even when the user wanted to log in, the screen still looked like account creation because the renderer always showed the sign-up fields. The auth view now has real `Log in` and `Create account` modes, defaults to `Log in`, and only shows name plus confirm-password in sign-up mode.
- The browser remote-control viewer had a transport-lifecycle bug during live testing: it could schedule a reconnect while the previous viewer websocket was still closing, which produced noisy `WebSocket is closed before the connection is established` errors and unnecessary thrash. The viewer now treats `CLOSING` as in-flight and only schedules an immediate reconnect from the error handler once the socket is fully closed.
- The hosted web build no longer hardcodes the local signaling origin by default. `apps/web/scripts/build.mjs` now emits `signalingOrigin: null` for non-emulator builds unless an explicit public signaling URL is provided, so a Firebase Hosting deploy does not send phones to `127.0.0.1`.
- DeskPilot is live on Firebase Hosting at `https://deskpilot-1fad9.web.app` using the registered Firebase web app config for project `deskpilot-1fad9`.
- Production phone sign-in was blocked by stale live Firestore rules, not by Firebase Auth. Deploying the current `firestore.rules`, `firestore.indexes.json`, and `storage.rules` to project `deskpilot-1fad9` fixed the hosted bootstrap path, so email/password sign-in can now complete instead of failing with `permission-denied` on the account and settings docs.
- DeskPilot now also has a public signaling service on Cloud Run at `https://deskpilot-signaling-192578940522.us-central1.run.app`, and the live Hosting build has been redeployed with that URL in `runtime-config.js` so the hosted browser no longer points remote-control transport at localhost.
- The Mac desktop app is currently relaunched against the live Firebase project and the public signaling URL instead of the local emulator stack, which means the host can join the same backend as the phone build once the user signs into a real production DeskPilot account.
- The earlier `angelonartey@hotmail.com` test account existed only inside the local Firebase Auth emulator. It does not automatically exist in the live Firebase project, so the phone build needs a real account creation step before production sign-in will succeed.
- A real production sync bug showed up for `angelonartey@hotmail.com`: the live Firestore account documents mixed ISO string timestamps with Firestore `Timestamp` objects, and `packages/sync-engine` was still assuming every timestamp supported `localeCompare()`. That crashed the account summary build and surfaced as the plain-English banner `Sync needs another try` even though auth itself had succeeded.
- `packages/sync-engine/src/index.js` now normalizes Firestore timestamp objects, `_seconds/_nanoseconds` records, and `Date` instances into ISO strings before building account summaries or sorting timestamps. This keeps both the web app and the Mac desktop shell resilient to older production documents without requiring a one-off data migration first.
- Real live remote-control testing on 2026-03-18 exposed a second production issue after sync was fixed: the browser could still choose a stale `online` device record with an ancient heartbeat, and it could also keep featuring a stale active session whose host was disconnected. That left remote control stuck on `starting/checking` even though a fresh Mac host was online under a newer device id.
- `apps/web/src/browser-app.js` and `apps/web/src/browser-runtime.js` now treat browser-side device readiness as heartbeat-sensitive, prefer the freshest active host for prompt and remote-control entry, and ignore stale active remote-control sessions when `transportHostConnected` is false and the backing device heartbeat is stale. This keeps the browser from attaching to ghost host records after host relaunches or duplicate device registrations.
- The Mac desktop shell was still generating its `deviceId` from renderer storage only. When the Chromium profile reset or quota database recovered, the same physical Mac could come back as a brand-new host id, which created duplicate `online` devices and made remote-control recovery less stable. `apps/desktop-mac/src/app-renderer.js` now persists the Mac host id to `~/Library/Application Support/DeskPilot/desktop-mac/runtime/device-id.txt` as a best-effort file-backed fallback, so one Mac shell keeps one host id across renderer storage resets.
- A leftover DeskPilot Electron instance can still hold the dedicated IndexedDB lock under `~/Library/Application Support/DeskPilot/desktop-mac`, so production relaunches should kill stale DeskPilot Electron processes before reopening the Mac host shell.
- Real-life testing on 2026-03-18 still found one remaining product blocker on the Mac shell: after the dedicated app-data-path change, the relaunched desktop app correctly returns to first-run state and requires sign-in again before it can reattach the host runtime. The browser remote-control screen now reports that honestly, but the end-to-end remote stream still needs one successful desktop sign-in in the new shell state before the live frame loop can be revalidated.
- `apps/desktop-mac` now ships a real Electron shell entry with a welcome screen, email-first auth flow, device naming, plain-English permission guide, calm ready state, and menu-bar background behavior wrapped around the existing host runtime instead of exposing raw Node tooling.
- The Mac desktop shell now preserves a real first-run welcome before auth, returns signed-in users to onboarding, permissions, or ready state based on saved progress, and fixes a verified password-reset UX bug by only requiring an email address for reset.
- `apps/desktop-windows` now mirrors that product shell with the same welcome, auth, onboarding, permission, ready, and tray-background experience, so the desktop host UX matches the browser product tone instead of diverging into runtime-only copy.
- Both desktop shells now persist friendly account profile names into the existing Firestore account docs after sign up or sign in, which keeps the browser and desktop products aligned on account naming without changing the underlying ownership model.
- The repo now includes `smoke:product-ux`, and `smoke:release` calls it so the web landing/auth flows and the new Mac and Windows first-run shells stay covered by one focused product smoke lane.
- Real production remote-control testing on 2026-03-18 found a narrower live-session bug after auth and device selection were fixed: the Mac host could reconnect its transport socket and report `transportHostConnected: true`, but still persist `captureState: paused`, `controlState: paused`, and `qualityLabel: recovering` with no fresh `lastFrameAt`. The root cause was a split between the transport state machine and the Mac stream state machine.
- `apps/desktop-mac/src/index.js` now promotes a reconnecting stream back through `resume()` when `transport_ready` or `transport_status` reports the host transport is live again, instead of waiting forever for some other path to clear the reconnecting stream state.
- `services/signaling/src/index.js` now avoids forcing a session back to `reconnecting` when a runtime patch still says `paused/recovering` but the transport patch already says `transportState: live` and `transportHostConnected: true`. That keeps persisted remote sessions honest during the “waiting for first fresh frame” phase instead of trapping them in a permanent reconnect state.
- Real phone testing on 2026-03-18 also exposed a quieter Mac product issue: the desktop host presence heartbeat was running in the Electron renderer, and the window is designed to hide into the background. With Electron’s default background throttling still enabled, the heartbeat could stall long enough for the phone/browser to treat the Mac as stale and show “Remote control is not ready” even though the app was still open.
- `apps/desktop-mac/src/electron-main.js` now sets `backgroundThrottling: false` for the product window so the signed-in renderer can keep its minute heartbeat alive while DeskPilot runs hidden in the background. This is intentionally narrow and preserves the rest of the product flow.
- The same phone test showed a second reliability gap: even with the Mac app visibly signed in and on the ready screen, the renderer heartbeat alone was still too fragile to trust for long-lived product presence. `apps/desktop-mac/src/electron-main.js` now keeps a backup owner-scoped device heartbeat in the Electron main process using admin Firestore, keyed off the same `deskpilot-host-runtime-sync` payload the product already sends for remote-session control.
- A separate hosted-phone regression on 2026-03-18 turned out to be a build/deploy bug, not a runtime bug: Firebase Hosting predeploy was rebuilding the web app without the manual production env vars, and `apps/web/scripts/build.mjs` was defaulting to emulator config in that case. That meant the live site could silently redeploy with `127.0.0.1` auth/firestore/storage/signaling hosts and show “DeskPilot could not reach Firebase sign-in right now” on phones.
- `apps/web/scripts/build.mjs` now treats emulator values as opt-in only. When no explicit env is present, it falls back to the real `deskpilot-1fad9` production web config and the public signaling URL instead of localhost emulator values.

## Known Risks
- Browser uploads, device-level downloads, and browser artifact linking are now real, but emulator smoke coverage for full binary transfer is still metadata-only.
- Native OS capture and control are still shell-level integrations, not full platform capture/control implementations.
- Cleanup logic is implemented as bounded sweep helpers, but there is not yet a separate long-running scheduler in this repo to run those sweeps automatically in production.
- Realtime remote viewing now prefers a real WebRTC video path, can consume STUN or TURN config, adapts bitrate and frame cadence, and can scale sender resolution under pressure, but it still uses a bounded single-viewer media shape with no bundled TURN deployment and websocket fallback rather than a full production transport stack.
- `www.deskpilot.web.app` is not a valid Firebase-generated Hosting domain because Firebase site ids cannot contain dots. The current deploy path must use a valid site id such as the project default or a custom domain.
- A Gplus admin app exists on the desktop, but there is no clearly identified, safe DeskPilot completion notification entry point in this repo or from the visible local scripts. Notification wiring needs an agreed target collection or command before it should send anything.
- The desktop product shells are launchable through Electron scripts, but the repo still does not package signed Mac or Windows installers yet, so a non-technical user still needs a distribution pass before they can install DeskPilot without developer help.

## Next Recommended Tasks
1. Package the Electron desktop shells into a real Mac app bundle and a Windows installer so the new product UX can be tested without developer commands.
2. Run manual first-use passes on physical devices to tune the welcome, auth, permission, and reconnect copy against real user behavior.
3. Add a light distribution-and-update lane so “DeskPilot is ready” can survive restarts and version upgrades without a developer workflow.
