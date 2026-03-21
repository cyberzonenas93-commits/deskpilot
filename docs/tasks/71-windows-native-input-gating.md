# Task: windows-native-input-gating

Status: done
Depends on: windows-native-capture-capability, windows-native-session-frame-pipeline
Files: `deskpilot/apps/desktop-windows/*`, `deskpilot/docs/*`

Goal
Strengthen Windows input handling so the current DeskPilot permission model remains authoritative while native control support becomes more realistic.

Definition of done
- Windows input checks distinguish between permission blocks and missing native control capability.
- Supported native input actions use the bounded DeskPilot contract and stay safe behind the active-session gate.
- Tests cover allowed, blocked, and unsupported native input paths.

Verification
- `npm --prefix deskpilot/apps/desktop-windows run build`
- `npm --prefix deskpilot/apps/desktop-windows run test`

Notes
- Windows control checks now distinguish between permission blocks, limited native support, and missing native support.
- Supported Windows keyboard, pointer, and scroll actions now run through one bounded native dispatcher path while unsupported actions stay plain-English and safe.
