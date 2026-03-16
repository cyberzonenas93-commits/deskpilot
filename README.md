# DeskPilot

DeskPilot is a Firebase-backed desktop and mobile companion for running Codex from anywhere.

It has two production-facing apps:

- `desktop/`
  - Electron desktop app for macOS and Windows
  - owns local file access, Codex execution, approvals, terminal sessions, desktop streaming, and emulator control
- `mobile/`
  - Flutter mobile app for iPhone and Android
  - signs into the same DeskPilot account, sends prompts, monitors runs, replies in threads, and manages live sessions

The desktop and phone now connect automatically when they are signed into the same account. There is no machine-specific pairing requirement.

## Production-ready pieces

- Per-machine desktop identity and local state
- Same-account auto-connect between phone and desktop
- Firebase relay for internet access
- Approval and workspace security policies stored locally on each desktop
- Compatible AI-editor launching for apps like Cursor, VS Code-family editors, Zed, and JetBrains IDEs
- Explicit agent-runtime routing with resumable session metadata for Codex, Claude Code, Gemini CLI, Aider, Goose, and OpenCode when those CLIs are installed
- Desktop packaging scripts for distributable macOS and Windows builds
- End-user setup guide in [docs/end_user_setup.md](docs/end_user_setup.md)
- Release/operator guide in [docs/release_guide.md](docs/release_guide.md)

## Firebase project

- Project ID: `deskpilot-1fad9`
- Hosting URL: [https://deskpilot-1fad9.web.app](https://deskpilot-1fad9.web.app)
- Android package: `com.deskpilot.app`
- iOS bundle ID: `com.deskpilot.app`

## End-user setup

For a clean user-facing install flow, follow:

- [docs/end_user_setup.md](docs/end_user_setup.md)

That guide is written for someone who has already downloaded the phone app and the desktop app and just needs to get DeskPilot working.

## Release and publishing

For shipping DeskPilot to real users, follow:

- [docs/release_guide.md](docs/release_guide.md)

That guide covers:

- Firebase console requirements
- Functions, rules, and hosting deploys
- building desktop installers
- building Android and iPhone releases
- distribution steps for macOS, Windows, Android, and iPhone

## Desktop development

From `desktop/`:

```bash
npm install
npm start
```

Checks:

```bash
npm run check
npm test
```

Build distributables:

```bash
npm run dist:mac
npm run dist:win
```

Artifacts are written to `desktop/release/`.

## Mobile development

From `mobile/`:

```bash
flutter pub get
flutter run
```

Checks:

```bash
flutter analyze
flutter test
```

## Firebase deploys

From the repo root:

```bash
firebase deploy --only hosting
firebase deploy --only functions
firebase deploy --only firestore:rules,firestore:indexes
firebase deploy --only storage
```

## Notes

- DeskPilot defaults to Codex, but it can detect and execute other supported agent CLIs when they are installed locally.
- AI-editor compatibility detection currently scans installed desktop apps directly on macOS.
- iPhone push notifications still require APNs credentials in the Firebase console.
- Firebase Storage must be initialized in the Firebase console before media uploads from prompts can work.
- The desktop renderer currently uses Firebase web SDK modules from Google’s CDN, so the desktop app needs internet access.
