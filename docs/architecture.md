# DeskPilot Architecture

## Current Product Shape
- `apps/web` is the owner-facing surface for prompts, replies, monitoring, history, and starting remote sessions.
- `apps/desktop-mac` and `apps/desktop-windows` are host-side runtimes that register devices, expose device state, and participate in live sessions.
- `packages/shared-types` defines the product vocabulary for account, device, queue, session, upload, and plain-English result state.
- `packages/protocol` defines the wire envelopes shared by web, hosts, agent execution, and signaling.
- `packages/permissions-engine` keeps the default-on permission model and safe-path rules consistent across products.
- `packages/sync-engine` owns account-scoped state assembly and reconciliation.
- `packages/agent-sdk` owns bounded local execution and protocol translation for host-side work.
- `services/signaling` owns session joins, stream coordination, and service-side session lifecycle updates.

## What Is Real Now
- Firestore is now the durable source of truth for owner-scoped devices, queue items, sessions, uploads, and account summaries.
- Web prompt submission, agent queue execution, host presence, session lifecycle, and artifact metadata all persist through the real account-scoped data model.
- The web package still renders HTML-first views, but those views now read from persisted account state instead of fixture-only inputs.
- Firebase Hosting now ships a real browser runtime shell from `apps/web/dist`, with Firebase Auth bootstrapping and an account-scoped browser session.
- Remote control now uses a hybrid live transport: the `/transport` websocket stays the control-plane and fallback lane, while WebRTC carries the primary video stream and preferred low-latency control channel when available.

## MVP Runtime Boundaries
- Owner clients create prompts, read account state, and render plain-English views.
- Host runtimes publish owner-scoped device presence and current assignment state.
- The signaling service owns authoritative session lifecycle persistence and stale-session cleanup.
- The signaling service also coordinates WebRTC offer, answer, ICE, quality, and transport-state messages without becoming the video media relay itself.
- The agent runtime claims one bounded queue item at a time, respects active leases, and writes progress plus result summaries back into queue state.
- Upload and artifact handling currently persists metadata and safe display names. Binary transfer remains a later increment.

## Deployment Shape
- The hosted web app is now a static-deployed browser runtime that boots Firebase config, browser auth, and the owner account shell on the client.
- The real end-to-end product loop is validated locally through Firebase emulators and the release smoke suite.
- There is still no live SSR backend in this repo today. The deployable surface is a static Hosting bundle with a live browser runtime layered on top.

## Guardrails
- Keep remote control on a separate screen from prompt and history surfaces.
- Keep the owner account boundary central to every query and path.
- Keep every failure visible through `status`, `errorCode`, and plain-English `errorMessage`.
- Prefer thin runtime adapters over new abstraction layers.
- Keep websocket fallback healthy even when WebRTC is the preferred media path.
