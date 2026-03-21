# Task: binary-download-flow

Status: done
Depends on: binary-upload-flow
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`, `deskpilot/docs/*`

Goal
Let the browser open or download owner-safe saved files from Storage.

Definition of done
- Browser-visible artifact entries can resolve to safe download URLs.
- Download failures surface with clear next steps.
- The product does not expose unsafe raw Storage paths to the UI.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add tests for download URL wiring and owner-safe artifact resolution.
- `npm --prefix deskpilot/apps/web run test`

Notes
- `packages/sync-engine` now exports an owner-safe download resolver that validates persisted upload and artifact metadata before the browser requests a Storage URL.
- The browser `/devices/` route now opens saved files by `uploadId`, keeps raw Storage paths out of the HTML, and surfaces clear retry copy when a saved file is missing or unavailable.
