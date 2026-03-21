# Task: reconnect-resilience-hardening

Status: done
Depends on: network-impairment-validation
Files: `deskpilot/apps/web/*`, `deskpilot/apps/web/test/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/docs/*`

Goal
Tighten the reconnect path so transport retries, fallback, and user-facing state stay dependable during real network interruptions.

Definition of done
- The browser and host runtimes recover more safely from stale or failed transport peers.
- Reconnect and fallback states avoid stuck media/control paths.
- Tests cover the hardened reconnect behavior.

Verification
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Keep this bounded to resilience and user-facing clarity. Do not replace the current transport architecture.
