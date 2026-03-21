# Task: ice-candidate-handling

Status: done
Depends on: stun-turn-integration
Files: `deskpilot/services/signaling/*`, `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/packages/protocol/*`

Goal
Make ICE candidate handling safer across offer, answer, reconnect, and fallback timing so candidate ordering or timing does not quietly break remote sessions.

Definition of done
- Browser and host runtimes buffer remote ICE candidates until the remote description is ready.
- The signaling transport relays ICE messages without dropping the fields needed for debugging or ordering.
- Reconnect or late-join timing does not break candidate application in the happy path tests.

Verification
- `npm --prefix deskpilot/services/signaling run test`
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Keep the signaling service as the relay and control plane. Do not turn it into a media relay.
- Completed on 2026-03-18 after buffering remote ICE candidates until remote descriptions were ready in the browser, Mac host, and Windows host runtimes, and after adding relay sequencing metadata for transport signals in signaling.
