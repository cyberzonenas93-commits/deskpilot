# Task: premium-ui-tokens-and-components

Status: done
Depends on: brand-asset-pipeline
Files: `deskpilot/packages/ui/*`, `deskpilot/apps/web/src/*`

Goal
Rebuild the shared DeskPilot UI layer around a minimal dark premium design system derived from the icon pack.

Definition of done
- Shared UI tokens define calm dark backgrounds, text, accents, spacing, and state colors.
- Cards, buttons, list rows, disclosures, and form controls match the new DeskPilot design language.
- The updated primitives stay mobile-first and keep the current product copy readable.

Verification
- `npm --prefix deskpilot/packages/ui run test`
- `npm --prefix deskpilot/apps/web run test`

Notes
- Favor spacing and typography over heavy borders, shadows, or decoration.
