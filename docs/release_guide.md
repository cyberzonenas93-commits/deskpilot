# DeskPilot Release Guide

This guide is for the person shipping DeskPilot to real users.

## 1. Firebase project checklist

In Firebase project `deskpilot-1fad9`, make sure all of these are enabled:

- Authentication
  - Email/Password
- Firestore
- Cloud Functions
- Firebase Hosting
- Firebase Storage
- Cloud Messaging

Also complete:

- APNs setup for iPhone push notifications
- Android notification defaults as needed

## 2. Deploy the backend

From the repo root:

```bash
firebase deploy --only firestore:rules,firestore:indexes
firebase deploy --only storage
firebase deploy --only functions
firebase deploy --only hosting
```

## 3. Build desktop installers

From `desktop/`:

```bash
npm install
npm run dist:mac
npm run dist:win
```

Artifacts will be written to:

- `desktop/release/`

Typical artifacts:

- macOS `.dmg`
- macOS `.zip`
- Windows installer
- Windows portable build

## 4. Build mobile releases

From `mobile/`:

### Android

```bash
flutter pub get
flutter build appbundle --release
```

### iPhone

Use Xcode or Flutter to build an App Store/TestFlight archive:

```bash
flutter build ipa --release
```

If you prefer Xcode:

1. Open `mobile/ios/Runner.xcworkspace`
2. Select the `Runner` scheme
3. Archive the app
4. Upload to App Store Connect

## 5. Platform-specific release requirements

### macOS

For public distribution, use:

- a Developer ID Application certificate
- notarization

Unsigned macOS builds are fine for internal testing, but not for polished public distribution.

### Windows

For the smoothest install experience, sign the installer with a code-signing certificate.

### Android

You need:

- a release keystore
- Play Console listing assets
- privacy policy/support information if required by your listing

### iPhone

You need:

- an Apple Developer account
- App Store Connect metadata
- APNs set up in Firebase
- privacy policy/support information if required by your listing

## 6. First public-release checklist

Before sending DeskPilot to users, verify:

- desktop app signs in successfully
- phone app signs in successfully
- same-account auto-connect works
- phone can send a prompt
- desktop receives and runs the task
- reply flow works
- approval flow works
- push notifications work
- desktop stream works
- emulator mode works
- terminal session works

## 7. What the user setup looks like

The end-user setup flow is documented separately here:

- [docs/end_user_setup.md](end_user_setup.md)

That is the guide you can hand to a normal user after shipping the desktop and mobile builds.
