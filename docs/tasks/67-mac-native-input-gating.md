# Task: mac-native-input-gating

Status: done
Depends on: mac-native-capture-capability, mac-native-session-frame-pipeline
Files: `deskpilot/apps/desktop-mac/*`, `deskpilot/docs/*`

Goal
Strengthen macOS input handling so the current DeskPilot permission model remains authoritative while native control support becomes more realistic.

Definition of done
- Mac input checks distinguish between permission blocks and missing native control capability.
- Supported native input actions use the bounded DeskPilot contract and stay safe behind the active-session gate.
- Tests cover allowed, blocked, and unsupported native input paths.

Verification
- `npm --prefix deskpilot/apps/desktop-mac run build`
- `npm --prefix deskpilot/apps/desktop-mac run test`

Notes
- The Mac host now distinguishes between blocked native input, limited keyboard-only native input, and fuller pointer-ready native input.
- Native Mac input dispatch is now pluggable and action-aware, so unsupported pointer or scroll actions fail clearly instead of looking silently accepted.
