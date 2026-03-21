# Task: web-plain-english-feed

Status: done
Depends on: web-session-history, sync-engine
Files: `deskpilot/apps/web/*`, `deskpilot/packages/shared-types/*`

Goal
Create the user-facing activity feed that explains system events in short English.

Definition of done
- Event copy is readable without developer context.
- Technical errors are mapped to title, message, and next-step copy.
- The feed can summarize sync, queue, and session events consistently.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add feed tests for success, retry, permission, and connection-loss events.
