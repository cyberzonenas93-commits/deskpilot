# DeskPilot Known Limitations

## Current MVP Limits
- Browser uploads and download actions now work against owner-scoped Storage metadata, but emulator smoke still does not move binary bytes through Storage end-to-end.
- Native OS capture and control now have bounded capability, frame, and input paths plus smoke coverage, but they are still not deep production-grade platform adapters.
- Realtime remote viewing now prefers a real WebRTC media path, but the current transport shape is still single-viewer, peer-to-peer, and direct-connect only.
- Cleanup is implemented as explicit bounded sweeps, but this repo still does not include a separate long-running scheduler for automatic production cleanup cadence.

## Deliberate Tradeoffs
- Queue claiming is transaction-safe for the current Firestore-backed owner flow, but it still assumes one account-scoped worker pool rather than a large distributed fleet.
- The signaling service and sync engine can sweep stale sessions, queue claims, and device heartbeats, but there is not yet a separate long-running background worker in this repo for automated production cleanup cadence.
- The current web package still prioritizes readable HTML-first rendering, even as the browser runtime becomes more interactive.
- Native-runtime smoke covers bounded capability reporting and reconnect-quality state with stubbed helpers, but real host validation is still needed on macOS and Windows before treating OS capture/control as production ready.
- The current WebRTC path can consume TURN credentials, render a coturn config, validate a local relay-only call, and adapt bitrate plus sender resolution, but this repo still does not provision a public TURN deployment or support multi-viewer session negotiation.

## Phase 14 Validation
- `npm --prefix deskpilot run smoke:transport` now proves that the signaling transport can relay continuous frames, accept a viewer quality change, forward bounded live input, surface the live viewer in browser rendering, and persist reconnect-state when the transport drops.
- `npm --prefix deskpilot run smoke:webrtc` now proves that the host runtimes can negotiate WebRTC media, deliver a real video frame, accept low-latency quality and input messages over the live control channel, and persist transport state back through signaling.
- `npm --prefix deskpilot run smoke:connectivity` now proves the production-connectivity layer can apply configured ICE servers, keep ICE sequencing metadata, degrade bitrate and resolution under constrained stats, expose internal RTT and fallback frame delay metrics, and renegotiate after a host reconnect.
- `npm --prefix deskpilot run smoke:turn-relay` now proves DeskPilot can gather relay candidates and complete a relay-only peer connection through a real local TURN service.
- `npm --prefix deskpilot run smoke:network-matrix` now proves the deterministic high-latency, packet-loss, low-bitrate, and reconnect matrix stays aligned with the current runtime behavior.
- `npm --prefix deskpilot run smoke:release` now includes all three transport and connectivity smoke passes before the broader native-runtime and emulator-backed product loop.
- Manual host validation is still required for real macOS and Windows devices to confirm practical frame cadence, browser resize feel, scroll fidelity, keyboard layout edge cases, latency under real desktop load, and cross-network TURN behavior outside a single-machine relay.
