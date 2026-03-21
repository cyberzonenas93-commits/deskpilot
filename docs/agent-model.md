# DeskPilot Agent Model

## Role
- The agent runtime turns owner prompts and system commands into bounded host-side work.
- It should never run the whole product at once.
- It should always report progress and outcomes back into account-scoped records.

## Flow
1. A prompt or control action creates a queue item and any required command/session records.
2. A host-side runner claims one bounded task at a time.
3. The runner emits progress, permission checks, and result summaries.
4. The final state is written back as plain-English queue/session updates.

## Product Contract
- Progress updates must be short and readable.
- Failures must store both machine-readable codes and plain-English messages.
- Task execution must stay resumable: if a host reconnects, unfinished work should still be discoverable from persisted queue records.
- Remote control, prompt execution, and file flows can share infrastructure, but they should keep separate user-facing surfaces.

## Current MVP State
- The runner, Codex adapter, and Firestore-backed queue executor are all live.
- Prompt work now persists into account-scoped queue records, can be claimed by the bounded executor, and writes progress plus final summaries back into Firestore.
- Claiming is best-effort lease-based today. It avoids stealing active work and can reclaim stale leases, but it is not yet a transactional distributed worker system.
- Plain-English summaries are the default output. Raw codes and deeper detail remain secondary metadata for history, feed, and debugging views.
