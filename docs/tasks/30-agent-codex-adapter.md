# Task: agent-codex-adapter

Status: done
Depends on: agent-sdk-runner, protocol-envelope
Files: `deskpilot/packages/agent-sdk/*`

Goal
Create the adapter that lets the agent runtime speak DeskPilot protocol envelopes.

Definition of done
- The adapter translates between internal task events and protocol envelopes.
- Adapter boundaries are explicit and small.
- Adapter failures produce short, plain-English summaries.

Verification
- `npm --prefix deskpilot/packages/agent-sdk run build`
- Add contract tests for request translation, response translation, and adapter failure cases.
