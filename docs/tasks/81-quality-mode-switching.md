# Task: quality-mode-switching

Status: done
Depends on: browser-frame-render-loop
Files: `deskpilot/apps/web/*`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`, `deskpilot/services/signaling/*`, `deskpilot/packages/protocol/*`

Goal
Add simple low, balanced, and high session quality modes that can tune the live frame loop without widening the UI.

Definition of done
- The browser exposes a simple quality selector on the remote-control screen.
- Hosts react to quality changes with bounded frame-rate or size adjustments.
- Persisted session state reflects the selected and effective quality clearly.
- Reconnect behavior keeps or safely resets the requested quality mode.

Verification
- `npm --prefix deskpilot/apps/web run test`
- `npm --prefix deskpilot/apps/desktop-mac run test`
- `npm --prefix deskpilot/apps/desktop-windows run test`
- `npm --prefix deskpilot/services/signaling run test`

Notes
- Keep the first version to three obvious modes instead of building a granular performance panel.
