# Task: brand-asset-pipeline

Status: done
Depends on: phase13-ui-system-queue
Files: `deskpilot/deskpilot_icon_pack.zip`, `deskpilot/apps/web/assets/*`, `deskpilot/apps/web/scripts/*`, `deskpilot/apps/web/src/*`

Goal
Use the provided icon pack as the DeskPilot brand source for browser icons, splash-facing assets, and shared brand references in the web shell.

Definition of done
- The icon pack is extracted into stable app assets that are safe to ship in the web build.
- The browser build copies those assets into `dist`.
- The browser document references the shipped icon assets and a simple branded app manifest or splash-facing metadata.

Verification
- `npm --prefix deskpilot/apps/web run build`

Notes
- Use the icon pack directly. Do not invent a second icon style.
