# Task: live-web-screen-reskin

Status: done
Depends on: premium-ui-tokens-and-components
Files: `deskpilot/apps/web/src/*`, `deskpilot/packages/ui/*`

Goal
Apply the new DeskPilot design system to the live browser routes so device list, prompt flow, remote control, and history all feel consistent and premium.

Definition of done
- The device list, prompt screen, remote-control screen, and history screens all use the refreshed component system.
- Prompting stays conversation-like and plain-English instead of dashboard-like.
- Remote control stays quiet and clean, with controls kept secondary to the live content.

Verification
- `npm --prefix deskpilot/apps/web run build`
- `npm --prefix deskpilot/apps/web run test`

Notes
- Keep the UI simpler, not denser. If a screen feels busy, remove detail instead of adding chrome.
