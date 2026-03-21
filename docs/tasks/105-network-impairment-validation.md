# Task: network-impairment-validation

Status: done
Depends on: turn-relay-validation
Files: `deskpilot/scripts/*`, `deskpilot/package.json`, `deskpilot/docs/host-validation.md`

Goal
Add one deterministic validation pass for the network conditions that matter most in the field: high latency, packet loss, and reconnect churn.

Definition of done
- A dedicated command runs a bounded network-impairment matrix.
- The matrix reports how DeskPilot responds under latency, loss, and reconnect pressure.
- Docs explain what parts are simulated and what still requires live-network checks.

Verification
- `npm --prefix deskpilot run smoke:network-matrix`

Notes
- Keep the matrix deterministic. Real network labs are a later operational step.
