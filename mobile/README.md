# DeskPilot Mobile

DeskPilot Mobile is the phone companion for the DeskPilot desktop app.

It signs into the same DeskPilot account as the desktop app and automatically connects to available desktops through Firebase.

## Development

```bash
flutter pub get
flutter analyze
flutter test
flutter run
```

## Release builds

### Android

```bash
flutter build appbundle --release
```

### iPhone

```bash
flutter build ipa --release
```

## User-facing setup

The end-user setup flow is documented in:

- [../docs/end_user_setup.md](../docs/end_user_setup.md)
