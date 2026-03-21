# Task: turn-server-deployment-pack

Status: done
Depends on: phase15-real-world-validation-queue
Files: `deskpilot/.env.example`, `deskpilot/docs/deployment.md`, `deskpilot/docs/turn-deployment.md`, `deskpilot/infra/turn/*`, `deskpilot/scripts/*`, `deskpilot/package.json`

Goal
Ship a practical TURN deployment pack so DeskPilot can move from “TURN-ready code” to a real operator-facing relay setup with clear local and production instructions.

Definition of done
- The repo includes a TURN config template and helper script that can render a runnable `turnserver` config from DeskPilot env values.
- The env example and deployment docs explain how DeskPilot runtime config maps to TURN deployment values.
- Package scripts make the TURN config/render path easy to run locally.

Verification
- `node deskpilot/scripts/render-turn-config.mjs --stdout`
- `npm --prefix deskpilot run queue:validate`

Notes
- Keep this bounded to deployment assets and runtime config docs. Real relay validation belongs in the next task.
