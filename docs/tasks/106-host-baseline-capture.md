# Task: host-baseline-capture

Status: done
Depends on: network-impairment-validation
Files: `deskpilot/scripts/*`, `deskpilot/docs/host-validation.md`, `deskpilot/docs/validation-baseline.md`

Goal
Give DeskPilot one consistent way to capture real RTT, frame-delay, and input-delay baselines during physical host checks.

Definition of done
- The repo includes a small baseline-capture helper or template for Mac and Windows host validation.
- Host-validation docs explain where to record latency, resize, scroll, and keyboard findings.
- Output stays simple enough to compare runs over time.

Verification
- `node deskpilot/scripts/capture-host-baseline.mjs --help`

Notes
- This task is about repeatable capture and reporting, not a new telemetry system.
