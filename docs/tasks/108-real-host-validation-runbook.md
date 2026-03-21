# Task: real-host-validation-runbook

Status: done
Depends on: host-baseline-capture, reconnect-resilience-hardening
Files: `deskpilot/docs/host-validation.md`, `deskpilot/docs/deployment.md`, `deskpilot/docs/known-limitations.md`

Goal
Finalize one operator-friendly runbook for real Mac and Windows validation, including TURN checks, latency capture, reconnect checks, and what still counts as a known limitation.

Definition of done
- The host-validation doc includes a concrete Mac and Windows pass with latency, resize, scroll, keyboard, reconnect, and relay checks.
- Deployment docs explain the order to bring up Hosting, signaling, and TURN for a real validation pass.
- Known limitations call out what the runbook still cannot prove automatically.

Verification
- `npm --prefix deskpilot run memory:check`

Notes
- Keep the runbook practical. It should help a human validate the product, not describe an imaginary lab.
