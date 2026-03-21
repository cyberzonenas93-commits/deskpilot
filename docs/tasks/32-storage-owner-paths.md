# Task: storage-owner-paths

Status: done
Depends on: file-browser-safe-paths, firestore-rules
Files: `storage.rules`, `deskpilot/apps/desktop-mac/*`, `deskpilot/apps/desktop-windows/*`

Goal
Wire upload and artifact flows to the owner-only storage paths.

Definition of done
- Desktop uploads target the planned account-scoped storage prefixes.
- Upload flows do not write outside owner-owned storage paths.
- User-facing error copy exists for rejected uploads.

Verification
- Review `storage.rules` against the implemented upload paths.
- Add upload tests for owner writes, blocked cross-account writes, and invalid path attempts.
