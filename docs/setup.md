# DeskPilot Setup

## Prerequisites
- Node.js 22 or newer
- npm 10 or newer
- Firebase CLI 15 or newer

## Install
1. Run `npm --prefix deskpilot install`.
2. Copy `deskpilot/.env.example` into your preferred local env file.
3. Fill in the Firebase client values if you want browser-facing Firebase access outside the emulator.

## Local Validation
1. Run `npm --prefix deskpilot run smoke:release`.
2. Run `npm --prefix deskpilot run smoke:native-runtime` if you only need the bounded native-runtime and remote-control quality pass.
3. Run `npm --prefix deskpilot run hosting:check`.
4. Run `python3 -m http.server 4173 -d deskpilot/apps/web/dist` if you want to preview the static MVP shell after `apps/web` builds.

## Emulator Flow
1. Start Firestore emulator-driven checks with `npm --prefix deskpilot run smoke:emulator-product`.
2. Use the emulator smoke as the source of truth for the real persisted prompt, session, host, and artifact loop.
3. Treat the hosted shell as a polished static surface until a full browser runtime is added.
