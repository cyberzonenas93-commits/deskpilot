# Task: turn-relay-validation

Status: done
Depends on: turn-server-deployment-pack
Files: `deskpilot/scripts/*`, `deskpilot/package.json`, `deskpilot/docs/host-validation.md`, `deskpilot/docs/known-limitations.md`

Goal
Prove that DeskPilot can actually use a relay-only TURN path instead of only accepting TURN env values.

Definition of done
- A relay validation command can start or target a real TURN service and verify relay candidate gathering plus a relay-only peer connection.
- Validation output stays plain-English and points to the missing deployment step if the TURN service is unavailable.
- Docs explain what the relay check proves and what still needs cross-network validation.

Verification
- `npm --prefix deskpilot run smoke:turn-relay`

Notes
- A local TURN server is acceptable here as long as the transport really uses relay candidates.
