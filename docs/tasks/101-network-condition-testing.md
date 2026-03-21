# Task: network-condition-testing

Status: done
Depends on: stun-turn-integration, ice-candidate-handling, adaptive-bitrate-system, resolution-scaling, latency-measurement
Files: `deskpilot/scripts/*`, `deskpilot/docs/*`, `deskpilot/apps/*`, `deskpilot/services/*`, `deskpilot/packages/*`

Goal
Prove the new production-connectivity path with focused automated checks for ICE flow, adaptive transport behavior, reconnect handling, and internal latency measurement.

Definition of done
- A focused smoke path covers the new transport behavior.
- Release-facing docs note what the automated connectivity checks prove and what still needs real-network validation.
- Queue, memory, and build log can describe the production-connectivity phase clearly.

Verification
- `npm --prefix deskpilot run smoke:webrtc`
- `npm --prefix deskpilot run smoke:release`
- `npm --prefix deskpilot run queue:validate`

Notes
- Keep the smoke checks practical. Simulated network pressure is good enough here if it stays deterministic.
- Completed on 2026-03-18 after adding `smoke:connectivity`, folding it into the release suite, proving ICE sequencing plus buffered candidate handling, validating adaptive bitrate and sender-side resolution scaling under constrained stats, measuring websocket RTT and fallback frame delay through the live transport path, and fixing a verified host reconnect bug so renegotiation resumes cleanly after transport loss.
