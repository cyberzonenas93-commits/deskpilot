# PHASE_PLAN

## Phase 0 - Foundations
- Goal: lock the repo into bounded execution before product work starts.
- Tasks: `foundation-monorepo-guardrails` through `signaling-shell`
- Outcome:
  - shared contracts exist
  - Firebase schema and rules are explicit
  - queue-aware sync and signaling shells are in place

## Phase 1 - Web Experience
- Goal: ship the smallest account-synced web flow before remote control.
- Tasks: `ui-mobile-primitives` through `web-plain-english-feed`
- Outcome:
  - sign-in shell, device list, prompt UI, session list, and plain-English summaries exist
  - remote control stays on its own screen

## Phase 2 - Host Apps
- Goal: register devices and establish per-platform control foundations.
- Tasks: `mac-host-shell` through `windows-streaming-base`
- Outcome:
  - macOS and Windows shells can register, report status, and prepare for streaming
  - permissions are checked visibly and early

## Phase 3 - Agent, Files, and Failure Handling
- Goal: wire in safe execution, safe file access, storage ownership, and user-facing error handling.
- Tasks: `agent-sdk-runner` through `observability-user-facing-errors`
- Outcome:
  - host-side jobs run through bounded adapters
  - file browsing stays within safe paths
  - upload paths remain owner-only
  - Firebase failures surface clearly

## Phase 4 - Release Hardening
- Goal: confirm the stack behaves as one product without expanding scope.
- Tasks: `release-smoke-checks`
- Outcome:
  - critical flows have smoke coverage
  - the queue and memory are current
  - the next build runs stay bounded

## Phase 5 - Real Persistence
- Goal: replace local-memory account and prompt flows with Firestore-backed state.
- Tasks: `runtime-docs-and-phase-queue` through `web-live-prompt-and-feed`
- Outcome:
  - runtime docs match the codebase
  - devices, queue items, and account snapshots can persist and replay
  - web reads from real account state instead of isolated local fixtures

## Phase 6 - Real Sessions And Hosts
- Goal: move live session ownership into persisted services and real host runtimes.
- Tasks: `signaling-session-persistence` through `mac-live-session-runtime`
- Outcome:
  - session lifecycle survives process memory
  - macOS host presence and session state are account-synced
  - remote-session surfaces can depend on real session records

## Phase 7 - Real Agent And File Flows
- Goal: wire bounded agent execution and owner-safe artifact flows into persisted product state.
- Tasks: `agent-queue-execution` through `artifact-metadata-persistence`
- Outcome:
  - prompt work is claimed and completed from real queue items
  - result summaries and artifacts become visible to the account

## Phase 8 - Windows Parity And Product Smoke
- Goal: close the largest host parity gaps and prove the end-to-end product slices work together.
- Tasks: `windows-live-presence` through `emulator-product-smoke`
- Outcome:
  - Windows host presence and session runtime match the mac lane more closely
  - emulator-backed smoke tests cover the real integration path

## Phase 9 - Live Browser Runtime And Runtime Safety
- Goal: evolve the polished MVP shell into a live browser product with realtime sync, binary transfers, safer claims, and cleanup.
- Tasks: `browser-auth-live-runtime` through `realtime-smoke-checks`
- Outcome:
  - the hosted web app can sign in, subscribe, and stay live in-browser
  - binary uploads and downloads work through owner-safe Storage paths
  - queue claims and stale-runtime cleanup are safer under concurrent work
  - host runtimes are incrementally hardened without rewriting their foundations

## Phase 10 - Native Remote Runtime Hardening
- Status: completed on 2026-03-17 after tasks `64` through `75` and the final native-runtime plus release smoke passes.
- Goal: deepen the practical native remote-desktop path without destabilizing the working browser/runtime loop.
- Tasks: `phase10-native-runtime-queue` through `native-runtime-smoke-checks`
- Outcome:
  - macOS and Windows hosts report clearer native capture and control capability
  - bounded frame pipelines can produce real session frames where the local platform allows it
  - browser remote-control surfaces show clearer quality, capture, and control state
  - reconnect and session-quality signals stay more consistent across browser, signaling, and hosts
  - smoke coverage proves the native-runtime hooks and recovery states without widening into a full platform rewrite

## Phase 11 - Realtime Transport And Remote Desktop Performance
- Status: completed on 2026-03-18 after tasks `76` through `82`, the dedicated transport smoke pass, and the full release smoke suite.
- Goal: turn bounded per-frame capture and control into a practical continuous remote-desktop loop without rewriting the current runtime model.
- Tasks: `phase11-realtime-transport-queue` through `real-host-validation`
- Outcome:
  - signaling owns a bounded realtime transport lane for live session streams
  - hosts can publish continuous frames instead of one-off snapshots
  - the browser remote-control screen can render a live stream and send low-latency input
  - quality modes and reconnect behavior stay visible and adjustable without leaking transport complexity into the UI
  - smoke coverage proves the transport loop before manual host validation on real macOS and Windows machines

## Phase 12 - WebRTC Media Transport And Latency Optimization
- Status: complete on 2026-03-18 with bounded WebRTC signaling, host media transport, browser playback, hybrid fallback, and validation tooling.
- Goal: upgrade the current websocket image transport into a lower-latency media path while keeping the existing fallback lane safe.
- Tasks: `phase12-media-transport-queue` through `host-validation-tools`
- Outcome:
  - signaling can relay WebRTC offers, answers, ICE candidates, and transport-state updates without replacing the existing session control plane
  - hosts can publish a real media track over WebRTC and still fall back to websocket-carried frames when the media path is unavailable
  - the browser remote-control screen can render a live media stream in the existing viewer shell without widening the UI
  - input and quality changes can prefer the lower-latency media session path while preserving safe websocket fallback
  - validation tooling can prove what the automated WebRTC path covers and what still needs real-host measurement

## Phase 13 - Brand UI System And Premium Surface Refresh
- Status: complete on 2026-03-18 after tasks `90` through `94`, the live web verification pass, and final UI docs.
- Goal: rebuild the shared UI layer and live browser screens around the new DeskPilot brand without rewriting the product flow.
- Tasks: `phase13-ui-system-queue` through `ui-system-docs-and-smoke`
- Outcome:
  - the icon pack is integrated as the source for browser brand assets, icons, and splash-facing surfaces
  - shared UI primitives expose calm dark tokens, spacing, chips, buttons, cards, and form controls that match the DeskPilot brand
  - device, prompt, remote-control, and history screens feel cleaner, simpler, and more premium while keeping the same live data model
  - UI docs and verification make the brand system easy to extend without reintroducing visual clutter

## Phase 14 - Production Connectivity And Performance
- Status: completed on 2026-03-18 with shared STUN/TURN config, safer ICE delivery, adaptive bitrate and resolution scaling, internal latency metrics, reconnect-safe renegotiation, and focused production-connectivity smoke coverage.
- Goal: improve cross-network connectivity, ICE handling, adaptive transport quality, internal latency measurement, and network validation while keeping the UI unchanged.
- Tasks: `phase14-production-connectivity-queue` through `network-condition-testing`
- Outcome:
  - shared STUN and TURN config is available to browser and host runtimes
  - ICE candidates are handled more safely across offer, answer, reconnect, and fallback timing
  - transport quality can adapt its bitrate, frame cadence, and resolution scaling to live network conditions
  - RTT, frame delay, and control-path delay are measured internally and can influence reconnect or fallback behavior
  - smoke coverage proves the production-connectivity path without widening into a new transport architecture

## Phase 15 - Real-World Deployment And Validation
- Status: completed on 2026-03-18 with a real TURN deployment pack, relay validation, deterministic network-matrix checks, host baseline capture tooling, reconnect hardening, and a field-ready host-validation runbook.
- Goal: provision a real TURN path, validate behavior across rough networks and physical hosts, capture latency baselines, and harden reconnect behavior while keeping the existing product model intact.
- Tasks: `phase15-real-world-validation-queue` through `real-host-validation-runbook`
- Outcome:
  - DeskPilot ships a practical TURN deployment pack and relay validation command instead of only env support
  - deterministic validation covers relay-only transport, impaired-network scenarios, and reconnect behavior in ways that mirror field risk
  - real-host validation has one clear runbook for Mac and Windows input, resize, scroll, latency, and reconnect checks
  - reconnect behavior and field-facing copy are tighter without widening the live UI or rewriting transport ownership

## Phase 16 - Productization And Friendly UX
- Status: in progress on 2026-03-18 to turn the engineering-complete runtime into a product a non-technical person can actually open, understand, and trust.
- Goal: add the real product experience around the existing runtime, sync, transport, and agent foundations without rewriting those systems.
- Tasks: `productization-queue` through `product-ux-smoke-checks`
- Outcome:
  - the web app feels like a real product with landing, sign up, login, reset, onboarding, empty states, navigation, files, history, remote control entry, and settings
  - the desktop hosts grow a real product shell with welcome, sign-in, onboarding, permission guidance, ready state, status, and background-running behavior
  - first-run states stay clear in plain English for signed out, no device, device not ready, permissions missing, reconnecting, and fully ready flows
  - product smoke checks prove the new friendly UX layer without reopening the transport, queue, or persistence architecture

## Run Rules
- Prefer one task per run.
- Never skip dependency order.
- If a task uncovers cross-cutting work, create a new bounded task instead of widening the current one.
