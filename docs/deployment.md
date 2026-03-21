# DeskPilot Deployment

## Current Deploy Shape
- Firebase Hosting serves a live browser runtime shell from `deskpilot/apps/web/dist`.
- The web build exports route HTML plus a browser bundle and `runtime-config.js`.
- The real persisted product loop is still validated locally through the Firestore emulator and release smoke suite.
- Browser sign-in uses Firebase Auth. For local emulator runs, set `DESKPILOT_AUTH_EMULATOR_HOST`.
- Browser uploads use Firebase Storage. For local emulator runs, set `DESKPILOT_STORAGE_EMULATOR_HOST`.
- Remote control can consume TURN and STUN config from the same `.env` values used by the browser and host runtimes.

## Before Deploy
1. Run `npm --prefix deskpilot install`.
2. Run `npm --prefix deskpilot run smoke:release`.
3. Run `npm --prefix deskpilot run hosting:check`.
4. Confirm `firebase login` is already authenticated for the correct Firebase account.
5. Confirm TURN and STUN env values are set for the signaling service, the browser build, and both host runtimes.

## Preview Deploy
1. Run `firebase --config firebase.json hosting:channel:deploy preview`.
2. Open the preview URL returned by Firebase.

## Live Deploy
1. Run `firebase --config firebase.json deploy --only hosting`.
2. Open the live Hosting URL returned by Firebase for the active site.

## TURN Deploy
1. Set `DESKPILOT_STUN_URLS`, `DESKPILOT_TURN_URLS`, `DESKPILOT_TURN_USERNAME`, and `DESKPILOT_TURN_CREDENTIAL` in the same environment used for the web build and host runtimes.
2. Render a `turnserver` config with `npm --prefix deskpilot run turn:config`.
3. Follow [turn-deployment.md](/Users/angelonartey/Desktop/codex-remote/deskpilot/docs/turn-deployment.md) to start a local or production TURN service with matching credentials.
4. Run the relay validation command before treating the deployment as cross-network ready.

## Local TURN Bring-Up
1. Install coturn once with `brew install coturn`.
2. Render a local config with `npm --prefix deskpilot run turn:config > /tmp/deskpilot-turnserver.conf`.
3. Start the relay with `turnserver -c /tmp/deskpilot-turnserver.conf`.
4. Run `npm --prefix deskpilot run smoke:turn-relay`.
5. Run `npm --prefix deskpilot run smoke:network-matrix`.

## Real Validation Order
1. Deploy Hosting or run the local browser build.
2. Start the signaling service with the same TURN and STUN env values.
3. Start the TURN service.
4. Run the smoke suite: `npm --prefix deskpilot run smoke:release`.
5. Run the physical Mac and Windows host passes from [host-validation.md](/Users/angelonartey/Desktop/codex-remote/deskpilot/docs/host-validation.md).
6. Record baseline metrics with `deskpilot/scripts/capture-host-baseline.mjs`.

## Important Naming Limitation
- Firebase Hosting site ids must be valid hostname labels and cannot contain dots.
- That means `www.deskpilot.web.app` is not a valid Firebase-generated Hosting domain for a site id.
- The current repo is ready for the default project site, such as `deskpilot-1fad9.web.app`, or another valid additional site id without dots.
- If you need a real `www` hostname, use a custom domain that you control instead of a `web.app` subdomain with dots.
