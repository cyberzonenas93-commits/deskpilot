# IMPLEMENTATION_QUEUE

Selection rule: pick the first `pending` task whose dependencies are all `done`.

Status values: `pending`, `in_progress`, `done`, `blocked`

Current state: tasks `01` through `108` are `done`. Phase 15 is complete, and phase 16 is now in progress to turn the live runtime into a user-friendly product layer across web and desktop.

| Order | Task | Phase | Depends On | Status | Task Doc | Planned Files |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | foundation-monorepo-guardrails | 0 | - | done | docs/tasks/01-foundation-monorepo-guardrails.md | AGENTS.md, docs/, scripts/, package.json |
| 02 | firestore-rules | 0 | foundation-monorepo-guardrails | done | docs/tasks/02-firestore-rules.md | ../firestore.rules, docs/FIREBASE_SCHEMA.md |
| 03 | firestore-indexes | 0 | firestore-rules | done | docs/tasks/03-firestore-indexes.md | ../firestore.indexes.json, docs/FIREBASE_SCHEMA.md |
| 04 | shared-types-core | 0 | foundation-monorepo-guardrails | done | docs/tasks/04-shared-types-core.md | packages/shared-types/ |
| 05 | protocol-envelope | 0 | shared-types-core | done | docs/tasks/05-protocol-envelope.md | packages/protocol/, packages/shared-types/ |
| 06 | permissions-engine-defaults | 0 | shared-types-core | done | docs/tasks/06-permissions-engine-defaults.md | packages/permissions-engine/, packages/shared-types/ |
| 07 | sync-engine | 0 | shared-types-core, protocol-envelope, permissions-engine-defaults | done | docs/tasks/07-sync-engine.md | packages/sync-engine/, packages/shared-types/, packages/protocol/ |
| 08 | signaling-shell | 0 | protocol-envelope, sync-engine, firestore-rules | done | docs/tasks/08-signaling-shell.md | services/signaling/, packages/protocol/, packages/sync-engine/ |
| 09 | ui-mobile-primitives | 1 | shared-types-core | done | docs/tasks/09-ui-mobile-primitives.md | packages/ui/ |
| 10 | web-auth-shell | 1 | ui-mobile-primitives, firestore-rules | done | docs/tasks/10-web-auth-shell.md | apps/web/, packages/ui/ |
| 11 | web-account-home | 1 | web-auth-shell, shared-types-core | done | docs/tasks/11-web-account-home.md | apps/web/, packages/shared-types/ |
| 12 | web-devices-page | 1 | web-auth-shell, shared-types-core, sync-engine | done | docs/tasks/12-web-devices-page.md | apps/web/, packages/sync-engine/ |
| 13 | web-device-detail-shell | 1 | web-devices-page | done | docs/tasks/13-web-device-detail-shell.md | apps/web/ |
| 14 | web-prompt-ui | 1 | ui-mobile-primitives, protocol-envelope | done | docs/tasks/14-web-prompt-ui.md | apps/web/, packages/ui/, packages/protocol/ |
| 15 | web-permissions-notice | 1 | ui-mobile-primitives, permissions-engine-defaults | done | docs/tasks/15-web-permissions-notice.md | apps/web/, packages/ui/, packages/permissions-engine/ |
| 16 | web-remote-session-shell | 1 | web-devices-page, web-prompt-ui, signaling-shell | done | docs/tasks/16-web-remote-session-shell.md | apps/web/, services/signaling/ |
| 17 | web-remote-control-screen | 1 | web-remote-session-shell | done | docs/tasks/17-web-remote-control-screen.md | apps/web/ |
| 18 | web-session-history | 1 | web-remote-session-shell | done | docs/tasks/18-web-session-history.md | apps/web/, packages/shared-types/ |
| 19 | web-session-sync | 1 | web-remote-session-shell, sync-engine | done | docs/tasks/19-web-session-sync.md | apps/web/, packages/sync-engine/ |
| 20 | web-plain-english-feed | 1 | web-session-history, sync-engine | done | docs/tasks/20-web-plain-english-feed.md | apps/web/, packages/shared-types/ |
| 21 | mac-host-shell | 2 | shared-types-core, protocol-envelope | done | docs/tasks/21-mac-host-shell.md | apps/desktop-mac/, packages/shared-types/, packages/protocol/ |
| 22 | mac-host-registration | 2 | mac-host-shell, sync-engine, firestore-rules | done | docs/tasks/22-mac-host-registration.md | apps/desktop-mac/, packages/sync-engine/ |
| 23 | mac-permissions-check | 2 | mac-host-shell, permissions-engine-defaults | done | docs/tasks/23-mac-permissions-check.md | apps/desktop-mac/, packages/permissions-engine/ |
| 24 | mac-streaming-base | 2 | mac-host-shell, signaling-shell | done | docs/tasks/24-mac-streaming-base.md | apps/desktop-mac/, services/signaling/ |
| 25 | mac-input-control | 2 | mac-streaming-base, mac-permissions-check | done | docs/tasks/25-mac-input-control.md | apps/desktop-mac/, packages/permissions-engine/ |
| 26 | windows-host-shell | 2 | shared-types-core, protocol-envelope | done | docs/tasks/26-windows-host-shell.md | apps/desktop-windows/, packages/shared-types/, packages/protocol/ |
| 27 | windows-host-registration | 2 | windows-host-shell, sync-engine, firestore-rules | done | docs/tasks/27-windows-host-registration.md | apps/desktop-windows/, packages/sync-engine/ |
| 28 | windows-streaming-base | 2 | windows-host-shell, signaling-shell | done | docs/tasks/28-windows-streaming-base.md | apps/desktop-windows/, services/signaling/ |
| 29 | agent-sdk-runner | 3 | shared-types-core, protocol-envelope, permissions-engine-defaults | done | docs/tasks/29-agent-sdk-runner.md | packages/agent-sdk/, packages/shared-types/, packages/protocol/ |
| 30 | agent-codex-adapter | 3 | agent-sdk-runner, protocol-envelope | done | docs/tasks/30-agent-codex-adapter.md | packages/agent-sdk/ |
| 31 | file-browser-safe-paths | 3 | mac-host-registration, windows-host-registration, permissions-engine-defaults | done | docs/tasks/31-file-browser-safe-paths.md | apps/desktop-mac/, apps/desktop-windows/, packages/permissions-engine/ |
| 32 | storage-owner-paths | 3 | file-browser-safe-paths, firestore-rules | done | docs/tasks/32-storage-owner-paths.md | ../storage.rules, apps/desktop-mac/, apps/desktop-windows/ |
| 33 | observability-user-facing-errors | 3 | sync-engine, signaling-shell, web-auth-shell | done | docs/tasks/33-observability-user-facing-errors.md | apps/web/, packages/sync-engine/, services/signaling/ |
| 34 | release-smoke-checks | 4 | web-remote-control-screen, web-session-sync, mac-input-control, windows-streaming-base, agent-codex-adapter, storage-owner-paths, observability-user-facing-errors | done | docs/tasks/34-release-smoke-checks.md | docs/, scripts/, apps/, packages/, services/ |
| 35 | runtime-docs-and-phase-queue | 5 | release-smoke-checks | done | docs/tasks/35-runtime-docs-and-phase-queue.md | docs/, scripts/ |
| 36 | firebase-runtime-config | 5 | runtime-docs-and-phase-queue | done | docs/tasks/36-firebase-runtime-config.md | package.json, packages/sync-engine/, services/signaling/ |
| 37 | firebase-account-sync-read-model | 5 | firebase-runtime-config | done | docs/tasks/37-firebase-account-sync-read-model.md | packages/sync-engine/ |
| 38 | firebase-device-presence-writes | 5 | firebase-account-sync-read-model | done | docs/tasks/38-firebase-device-presence-writes.md | packages/sync-engine/, apps/desktop-mac/, apps/desktop-windows/ |
| 39 | firebase-prompt-queue-persistence | 5 | firebase-runtime-config | done | docs/tasks/39-firebase-prompt-queue-persistence.md | packages/sync-engine/, packages/protocol/ |
| 40 | web-live-account-and-device-data | 5 | firebase-account-sync-read-model | done | docs/tasks/40-web-live-account-and-device-data.md | apps/web/, packages/sync-engine/ |
| 41 | web-live-prompt-and-feed | 5 | firebase-prompt-queue-persistence, web-live-account-and-device-data | done | docs/tasks/41-web-live-prompt-and-feed.md | apps/web/, packages/sync-engine/ |
| 42 | signaling-session-persistence | 6 | firebase-runtime-config | done | docs/tasks/42-signaling-session-persistence.md | services/signaling/, packages/sync-engine/ |
| 43 | mac-host-live-presence | 6 | firebase-device-presence-writes | done | docs/tasks/43-mac-host-live-presence.md | apps/desktop-mac/, packages/sync-engine/ |
| 44 | mac-live-session-runtime | 6 | signaling-session-persistence, mac-host-live-presence | done | docs/tasks/44-mac-live-session-runtime.md | apps/desktop-mac/, services/signaling/ |
| 45 | agent-queue-execution | 7 | firebase-prompt-queue-persistence, signaling-session-persistence | done | docs/tasks/45-agent-queue-execution.md | packages/agent-sdk/, packages/sync-engine/, packages/protocol/ |
| 46 | artifact-metadata-persistence | 7 | agent-queue-execution | done | docs/tasks/46-artifact-metadata-persistence.md | packages/sync-engine/, apps/web/, apps/desktop-mac/, apps/desktop-windows/ |
| 47 | web-live-session-history | 7 | signaling-session-persistence, web-live-account-and-device-data | done | docs/tasks/47-web-live-session-history.md | apps/web/, packages/sync-engine/ |
| 48 | windows-live-presence | 8 | firebase-device-presence-writes | done | docs/tasks/48-windows-live-presence.md | apps/desktop-windows/, packages/sync-engine/ |
| 49 | windows-live-session-runtime | 8 | signaling-session-persistence, windows-live-presence | done | docs/tasks/49-windows-live-session-runtime.md | apps/desktop-windows/, services/signaling/ |
| 50 | emulator-product-smoke | 8 | web-live-prompt-and-feed, web-live-session-history, mac-live-session-runtime, artifact-metadata-persistence, windows-live-session-runtime | done | docs/tasks/50-emulator-product-smoke.md | docs/, scripts/, apps/, packages/, services/ |
| 51 | browser-auth-live-runtime | 9 | emulator-product-smoke | done | docs/tasks/51-browser-auth-live-runtime.md | apps/web/, packages/sync-engine/, docs/ |
| 52 | browser-live-device-subscriptions | 9 | browser-auth-live-runtime | done | docs/tasks/52-browser-live-device-subscriptions.md | apps/web/, packages/sync-engine/ |
| 53 | browser-live-prompt-feed-subscriptions | 9 | browser-auth-live-runtime | done | docs/tasks/53-browser-live-prompt-feed-subscriptions.md | apps/web/, packages/sync-engine/ |
| 54 | browser-live-session-history-subscriptions | 9 | browser-live-device-subscriptions, browser-live-prompt-feed-subscriptions | done | docs/tasks/54-browser-live-session-history-subscriptions.md | apps/web/, packages/sync-engine/ |
| 55 | binary-upload-flow | 9 | browser-auth-live-runtime, artifact-metadata-persistence | done | docs/tasks/55-binary-upload-flow.md | apps/web/, packages/sync-engine/, docs/ |
| 56 | binary-download-flow | 9 | binary-upload-flow | done | docs/tasks/56-binary-download-flow.md | apps/web/, packages/sync-engine/, docs/ |
| 57 | artifact-browser-linking | 9 | browser-live-session-history-subscriptions, binary-upload-flow, binary-download-flow | done | docs/tasks/57-artifact-browser-linking.md | apps/web/, packages/sync-engine/ |
| 58 | transactional-queue-claiming | 9 | agent-queue-execution | done | docs/tasks/58-transactional-queue-claiming.md | packages/agent-sdk/, packages/sync-engine/, docs/ |
| 59 | stale-session-cleanup | 9 | signaling-session-persistence, transactional-queue-claiming | done | docs/tasks/59-stale-session-cleanup.md | services/signaling/, packages/sync-engine/, docs/ |
| 60 | stale-device-cleanup | 9 | windows-live-presence, mac-host-live-presence | done | docs/tasks/60-stale-device-cleanup.md | packages/sync-engine/, apps/desktop-mac/, apps/desktop-windows/, docs/ |
| 61 | mac-runtime-hardening | 9 | mac-live-session-runtime, stale-session-cleanup | done | docs/tasks/61-mac-runtime-hardening.md | apps/desktop-mac/, services/signaling/, packages/sync-engine/ |
| 62 | windows-runtime-hardening | 9 | windows-live-session-runtime, stale-session-cleanup, stale-device-cleanup | done | docs/tasks/62-windows-runtime-hardening.md | apps/desktop-windows/, services/signaling/, packages/sync-engine/ |
| 63 | realtime-smoke-checks | 9 | browser-live-session-history-subscriptions, artifact-browser-linking, transactional-queue-claiming, stale-session-cleanup, stale-device-cleanup, mac-runtime-hardening, windows-runtime-hardening | done | docs/tasks/63-realtime-smoke-checks.md | docs/, scripts/, apps/, packages/, services/ |
| 64 | phase10-native-runtime-queue | 10 | realtime-smoke-checks | done | docs/tasks/64-phase10-native-runtime-queue.md | docs/PHASE_PLAN.md, docs/IMPLEMENTATION_QUEUE.md, docs/tasks/ |
| 65 | mac-native-capture-capability | 10 | phase10-native-runtime-queue | done | docs/tasks/65-mac-native-capture-capability.md | apps/desktop-mac/, docs/ |
| 66 | mac-native-session-frame-pipeline | 10 | mac-native-capture-capability | done | docs/tasks/66-mac-native-session-frame-pipeline.md | apps/desktop-mac/, docs/ |
| 67 | mac-native-input-gating | 10 | mac-native-capture-capability, mac-native-session-frame-pipeline | done | docs/tasks/67-mac-native-input-gating.md | apps/desktop-mac/, docs/ |
| 68 | mac-remote-session-hardening | 10 | mac-native-session-frame-pipeline, mac-native-input-gating, mac-runtime-hardening | done | docs/tasks/68-mac-remote-session-hardening.md | apps/desktop-mac/, services/signaling/, docs/ |
| 69 | windows-native-capture-capability | 10 | phase10-native-runtime-queue | done | docs/tasks/69-windows-native-capture-capability.md | apps/desktop-windows/, docs/ |
| 70 | windows-native-session-frame-pipeline | 10 | windows-native-capture-capability | done | docs/tasks/70-windows-native-session-frame-pipeline.md | apps/desktop-windows/, docs/ |
| 71 | windows-native-input-gating | 10 | windows-native-capture-capability, windows-native-session-frame-pipeline | done | docs/tasks/71-windows-native-input-gating.md | apps/desktop-windows/, docs/ |
| 72 | windows-remote-session-hardening | 10 | windows-native-session-frame-pipeline, windows-native-input-gating, windows-runtime-hardening | done | docs/tasks/72-windows-remote-session-hardening.md | apps/desktop-windows/, services/signaling/, docs/ |
| 73 | browser-remote-control-ux-hardening | 10 | mac-remote-session-hardening, windows-remote-session-hardening | done | docs/tasks/73-browser-remote-control-ux-hardening.md | apps/web/, packages/ui/, docs/ |
| 74 | session-quality-and-reconnect-hardening | 10 | mac-remote-session-hardening, windows-remote-session-hardening, browser-remote-control-ux-hardening | done | docs/tasks/74-session-quality-and-reconnect-hardening.md | services/signaling/, apps/web/, apps/desktop-mac/, apps/desktop-windows/, docs/ |
| 75 | native-runtime-smoke-checks | 10 | session-quality-and-reconnect-hardening | done | docs/tasks/75-native-runtime-smoke-checks.md | docs/, scripts/, apps/, services/ |
| 76 | phase11-realtime-transport-queue | 11 | native-runtime-smoke-checks | done | docs/tasks/76-phase11-realtime-transport-queue.md | docs/PHASE_PLAN.md, docs/IMPLEMENTATION_QUEUE.md, docs/tasks/ |
| 77 | frame-transport-layer | 11 | phase11-realtime-transport-queue | done | docs/tasks/77-frame-transport-layer.md | services/signaling/, packages/protocol/, apps/desktop-mac/, apps/desktop-windows/ |
| 78 | browser-frame-render-loop | 11 | frame-transport-layer | done | docs/tasks/78-browser-frame-render-loop.md | apps/web/ |
| 79 | input-low-latency-loop | 11 | frame-transport-layer | done | docs/tasks/79-input-low-latency-loop.md | apps/web/, apps/desktop-mac/, apps/desktop-windows/, packages/protocol/ |
| 80 | session-performance-tuning | 11 | browser-frame-render-loop, input-low-latency-loop | done | docs/tasks/80-session-performance-tuning.md | services/signaling/, apps/web/, apps/desktop-mac/, apps/desktop-windows/ |
| 81 | quality-mode-switching | 11 | browser-frame-render-loop | done | docs/tasks/81-quality-mode-switching.md | apps/web/, apps/desktop-mac/, apps/desktop-windows/, services/signaling/, packages/protocol/ |
| 82 | real-host-validation | 11 | session-performance-tuning, quality-mode-switching | done | docs/tasks/82-real-host-validation.md | docs/, scripts/, apps/, services/ |
| 83 | phase12-media-transport-queue | 12 | real-host-validation | done | docs/tasks/83-phase12-media-transport-queue.md | docs/PHASE_PLAN.md, docs/IMPLEMENTATION_QUEUE.md, docs/tasks/ |
| 84 | webrtc-signaling | 12 | phase12-media-transport-queue | done | docs/tasks/84-webrtc-signaling.md | services/signaling/, packages/protocol/ |
| 85 | webrtc-host-stream | 12 | webrtc-signaling | done | docs/tasks/85-webrtc-host-stream.md | apps/desktop-mac/, apps/desktop-windows/, packages/protocol/ |
| 86 | webrtc-browser-player | 12 | webrtc-signaling | done | docs/tasks/86-webrtc-browser-player.md | apps/web/, packages/protocol/ |
| 87 | hybrid-transport-layer | 12 | webrtc-host-stream, webrtc-browser-player | done | docs/tasks/87-hybrid-transport-layer.md | services/signaling/, apps/web/, apps/desktop-mac/, apps/desktop-windows/, packages/protocol/ |
| 88 | input-latency-optimization | 12 | hybrid-transport-layer | done | docs/tasks/88-input-latency-optimization.md | apps/web/, apps/desktop-mac/, apps/desktop-windows/, packages/protocol/ |
| 89 | host-validation-tools | 12 | input-latency-optimization | done | docs/tasks/89-host-validation-tools.md | docs/, scripts/, apps/, services/ |
| 90 | phase13-ui-system-queue | 13 | host-validation-tools | done | docs/tasks/90-phase13-ui-system-queue.md | docs/PHASE_PLAN.md, docs/IMPLEMENTATION_QUEUE.md, docs/tasks/ |
| 91 | brand-asset-pipeline | 13 | phase13-ui-system-queue | done | docs/tasks/91-brand-asset-pipeline.md | deskpilot_icon_pack.zip, apps/web/assets/, apps/web/scripts/, apps/web/src/ |
| 92 | premium-ui-tokens-and-components | 13 | brand-asset-pipeline | done | docs/tasks/92-premium-ui-tokens-and-components.md | packages/ui/, apps/web/src/ |
| 93 | live-web-screen-reskin | 13 | premium-ui-tokens-and-components | done | docs/tasks/93-live-web-screen-reskin.md | apps/web/src/, packages/ui/ |
| 94 | ui-system-docs-and-smoke | 13 | live-web-screen-reskin | done | docs/tasks/94-ui-system-docs-and-smoke.md | docs/, scripts/, apps/web/, packages/ui/ |
| 95 | phase14-production-connectivity-queue | 14 | ui-system-docs-and-smoke | done | docs/tasks/95-phase14-production-connectivity-queue.md | docs/PHASE_PLAN.md, docs/IMPLEMENTATION_QUEUE.md, docs/tasks/ |
| 96 | stun-turn-integration | 14 | phase14-production-connectivity-queue | done | docs/tasks/96-stun-turn-integration.md | packages/protocol/, apps/web/scripts/, apps/web/src/, apps/desktop-mac/, apps/desktop-windows/, docs/ |
| 97 | ice-candidate-handling | 14 | stun-turn-integration | done | docs/tasks/97-ice-candidate-handling.md | services/signaling/, apps/web/, apps/desktop-mac/, apps/desktop-windows/, packages/protocol/ |
| 98 | adaptive-bitrate-system | 14 | ice-candidate-handling | done | docs/tasks/98-adaptive-bitrate-system.md | packages/protocol/, packages/protocol/src/node-webrtc.js, apps/web/, apps/desktop-mac/, apps/desktop-windows/, services/signaling/ |
| 99 | resolution-scaling | 14 | adaptive-bitrate-system | done | docs/tasks/99-resolution-scaling.md | packages/protocol/, packages/protocol/src/node-webrtc.js, apps/desktop-mac/, apps/desktop-windows/, services/signaling/ |
| 100 | latency-measurement | 14 | adaptive-bitrate-system | done | docs/tasks/100-latency-measurement.md | apps/web/, apps/desktop-mac/, apps/desktop-windows/, services/signaling/, packages/protocol/ |
| 101 | network-condition-testing | 14 | stun-turn-integration, ice-candidate-handling, adaptive-bitrate-system, resolution-scaling, latency-measurement | done | docs/tasks/101-network-condition-testing.md | scripts/, docs/, apps/, services/, packages/ |
| 102 | phase15-real-world-validation-queue | 15 | network-condition-testing | done | docs/tasks/102-phase15-real-world-validation-queue.md | docs/PHASE_PLAN.md, docs/IMPLEMENTATION_QUEUE.md, docs/tasks/ |
| 103 | turn-server-deployment-pack | 15 | phase15-real-world-validation-queue | done | docs/tasks/103-turn-server-deployment-pack.md | .env.example, docs/deployment.md, docs/turn-deployment.md, infra/turn/, scripts/, package.json |
| 104 | turn-relay-validation | 15 | turn-server-deployment-pack | done | docs/tasks/104-turn-relay-validation.md | scripts/, package.json, docs/host-validation.md, docs/known-limitations.md |
| 105 | network-impairment-validation | 15 | turn-relay-validation | done | docs/tasks/105-network-impairment-validation.md | scripts/, package.json, docs/host-validation.md |
| 106 | host-baseline-capture | 15 | network-impairment-validation | done | docs/tasks/106-host-baseline-capture.md | scripts/, docs/host-validation.md, docs/validation-baseline.md |
| 107 | reconnect-resilience-hardening | 15 | network-impairment-validation | done | docs/tasks/107-reconnect-resilience-hardening.md | apps/web/, apps/web/test/, apps/desktop-mac/, apps/desktop-windows/, docs/ |
| 108 | real-host-validation-runbook | 15 | host-baseline-capture, reconnect-resilience-hardening | done | docs/tasks/108-real-host-validation-runbook.md | docs/host-validation.md, docs/deployment.md, docs/known-limitations.md |
| 109 | productization-queue | 16 | real-host-validation-runbook | done | docs/tasks/109-productization-queue.md | docs/PHASE_PLAN.md, docs/IMPLEMENTATION_QUEUE.md, docs/tasks/ |
| 110 | web-landing-and-auth | 16 | productization-queue | done | docs/tasks/110-web-landing-and-auth.md | apps/web/, packages/ui/, packages/sync-engine/ |
| 111 | web-onboarding-flow | 16 | web-landing-and-auth | done | docs/tasks/111-web-onboarding-flow.md | apps/web/, packages/ui/, packages/sync-engine/ |
| 112 | web-empty-states | 16 | web-landing-and-auth | done | docs/tasks/112-web-empty-states.md | apps/web/, packages/ui/ |
| 113 | web-navigation-shell | 16 | web-landing-and-auth, web-empty-states | done | docs/tasks/113-web-navigation-shell.md | apps/web/, packages/ui/ |
| 114 | web-friendly-settings | 16 | web-onboarding-flow, web-navigation-shell | done | docs/tasks/114-web-friendly-settings.md | apps/web/, packages/ui/, packages/sync-engine/ |
| 115 | desktop-shell-app | 16 | productization-queue | done | docs/tasks/115-desktop-shell-app.md | apps/desktop-mac/, apps/desktop-windows/, package.json |
| 116 | desktop-welcome-screen | 16 | desktop-shell-app | done | docs/tasks/116-desktop-welcome-screen.md | apps/desktop-mac/, apps/desktop-windows/ |
| 117 | desktop-auth-flow | 16 | desktop-shell-app | done | docs/tasks/117-desktop-auth-flow.md | apps/desktop-mac/, apps/desktop-windows/, packages/sync-engine/ |
| 118 | desktop-onboarding-wizard | 16 | desktop-welcome-screen, desktop-auth-flow | done | docs/tasks/118-desktop-onboarding-wizard.md | apps/desktop-mac/, apps/desktop-windows/, packages/ui/ |
| 119 | desktop-permission-guide | 16 | desktop-onboarding-wizard | done | docs/tasks/119-desktop-permission-guide.md | apps/desktop-mac/, apps/desktop-windows/ |
| 120 | desktop-ready-state | 16 | desktop-permission-guide | done | docs/tasks/120-desktop-ready-state.md | apps/desktop-mac/, apps/desktop-windows/, packages/sync-engine/ |
| 121 | desktop-tray-and-background | 16 | desktop-ready-state | done | docs/tasks/121-desktop-tray-and-background.md | apps/desktop-mac/, apps/desktop-windows/ |
| 122 | product-ux-smoke-checks | 16 | web-onboarding-flow, web-empty-states, web-navigation-shell, web-friendly-settings, desktop-tray-and-background | done | docs/tasks/122-product-ux-smoke-checks.md | apps/web/, apps/desktop-mac/, apps/desktop-windows/, docs/, scripts/ |
