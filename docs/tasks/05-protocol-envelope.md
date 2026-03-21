# Task: protocol-envelope

Status: done
Depends on: shared-types-core
Files: `deskpilot/packages/protocol/*`, `deskpilot/packages/shared-types/*`

Goal
Define the transport-agnostic envelopes for commands, prompts, signals, and remote-control events.

Definition of done
- `packages/protocol` exports versioned envelopes for prompt, session, and control traffic.
- Envelope names and payloads line up with shared types.
- The protocol is readable enough to be used by web, desktop, and signaling code.

Verification
- `npm --prefix deskpilot/packages/protocol run build`
- Add fixture checks that serialize and parse at least one example of each envelope.
- `npm --prefix deskpilot/packages/protocol run test`
