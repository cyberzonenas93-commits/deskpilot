# DeskPilot TURN Deployment

## Goal
DeskPilot already knows how to consume TURN and STUN config at runtime. This doc covers the missing operator step: standing up a real `turnserver` with credentials that match the DeskPilot env values.

## Runtime Mapping
- `DESKPILOT_STUN_URLS`
  Used by browser and host peers as the STUN list.
- `DESKPILOT_TURN_URLS`
  Used by browser and host peers as the TURN list.
- `DESKPILOT_TURN_USERNAME`
  Passed to WebRTC peers and rendered into the local `turnserver` config.
- `DESKPILOT_TURN_CREDENTIAL`
  Passed to WebRTC peers and rendered into the local `turnserver` config.
- `DESKPILOT_TURN_REALM`
  TURN realm for local or production `turnserver`.
- `DESKPILOT_TURN_PORT`
  TURN listening port.
- `DESKPILOT_TURN_LISTEN_IP`
  Local bind IP for the TURN process.
- `DESKPILOT_TURN_RELAY_IP`
  Relay IP presented by `turnserver`.
- `DESKPILOT_TURN_EXTERNAL_IP`
  Optional public IP override when the TURN host sits behind NAT.
- `DESKPILOT_TURN_MIN_PORT` and `DESKPILOT_TURN_MAX_PORT`
  Relay UDP/TCP port range.

## Render A Local Config
1. Copy `deskpilot/.env.example` into your real env file or export the same variables in your shell.
2. Run:

```bash
npm --prefix deskpilot run turn:config > /tmp/deskpilot-turnserver.conf
```

3. Inspect the rendered config and confirm the username, realm, listen IP, relay IP, and port range are correct for the host you will run.

## Start A Local TURN Service
If `turnserver` is installed locally:

```bash
turnserver -c /tmp/deskpilot-turnserver.conf
```

The same rendered config can be copied to a production host that runs `coturn`.

## Production Notes
- Use a public DNS name or public IP in `DESKPILOT_TURN_URLS`.
- Set `DESKPILOT_TURN_EXTERNAL_IP` when the TURN host is behind NAT.
- Open the TURN listening port and the configured relay port range in the host firewall.
- Keep the same TURN credentials in the signaling, browser-build, and host-runtime environments so both peers offer the same relay options.
- Start with both UDP and TCP TURN URLs, then trim only after field validation.

## What This Enables
- Browser and host peers can gather relay candidates instead of relying on direct peer connectivity alone.
- The next validation step can force relay-only behavior to prove the TURN path actually works.

## What This Does Not Prove Yet
- Real cross-NAT connectivity still needs a relay validation command against a running TURN server.
- Physical Mac and Windows host latency still needs manual field validation.
