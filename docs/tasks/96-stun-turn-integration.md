# Task: stun-turn-integration

Status: done
Depends on: phase14-production-connectivity-queue
Files: `deskpilot/packages/protocol/*`, `deskpilot/apps/web/scripts/*`, `deskpilot/apps/web/src/*`, `deskpilot/apps/desktop-mac/src/*`, `deskpilot/apps/desktop-windows/src/*`, `deskpilot/docs/*`

Goal
Give the browser and both host runtimes a real shared ICE-server configuration path so DeskPilot can use STUN by default and TURN when credentials are supplied.

Definition of done
- Shared code can resolve ICE servers from env or runtime config without duplicating parsing logic.
- The browser runtime receives ICE server config through `runtime-config.js`.
- Mac and Windows runtimes use the same ICE server config for their WebRTC peers.
- The config path stays safe when TURN credentials are missing.

Verification
- `npm --prefix deskpilot/packages/protocol run test`
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Use a practical default STUN server, but do not require TURN credentials in local development.
