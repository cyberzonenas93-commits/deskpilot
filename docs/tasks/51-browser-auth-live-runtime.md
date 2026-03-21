# Task: browser-auth-live-runtime

Status: done
Depends on: emulator-product-smoke
Files: `deskpilot/apps/web/*`, `deskpilot/packages/sync-engine/*`, `deskpilot/docs/*`

Goal
Turn the hosted web shell into a real browser app with Firebase auth, account bootstrap, and a live signed-in runtime.

Definition of done
- The browser app can sign in, sign out, and react to real auth state changes without rebuilding the page.
- Firebase runtime config is available safely to the browser build.
- The web shell can mount a live signed-in experience instead of only static route previews.

Verification
- `npm --prefix deskpilot/apps/web run build`
- Add browser runtime tests for auth-state rendering and config bootstrapping.
- `npm --prefix deskpilot/apps/web run test`

Notes
- `apps/web` now exports a real browser runtime shell, a bundled browser app entry, and a generated `runtime-config.js` file instead of only a static preview export.
- The browser app now uses Firebase Auth, bootstraps owner-scoped user/account/settings docs on first sign-in, and renders a live signed-in account shell without rebuilding the page.
