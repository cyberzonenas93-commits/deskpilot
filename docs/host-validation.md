# DeskPilot Host Validation

## What Automation Proves
- `npm --prefix deskpilot run smoke:transport` proves the websocket transport lane, reconnect copy, quality changes, and live input fallback path.
- `npm --prefix deskpilot run smoke:webrtc` proves bounded WebRTC offer, answer, ICE, video delivery, quality changes, and control-channel input against the in-repo host runtimes.
- `npm --prefix deskpilot run smoke:connectivity` proves TURN/STUN config is accepted by the host runtime, transport signals keep sequencing metadata, adaptive bitrate and sender-side resolution scaling respond to constrained stats, websocket RTT and fallback frame delay are measurable, and host reconnect can renegotiate cleanly with a connected viewer.
- `npm --prefix deskpilot run smoke:turn-relay` proves DeskPilot can open a relay-only peer connection through a real `turnserver` instead of only accepting TURN env values.
- `npm --prefix deskpilot run smoke:network-matrix` proves the deterministic latency, packet-loss, low-bitrate, and reconnect validation matrix stays green on the current runtime.
- `npm --prefix deskpilot run smoke:release` runs all three transport checks plus the broader product loop checks.

## Before A Real Host Pass
1. Bring up Hosting, signaling, and TURN with the same env values the browser and hosts will use.
2. Run `npm --prefix deskpilot run smoke:turn-relay`.
3. Run `npm --prefix deskpilot run smoke:network-matrix`.
4. Pick the host platform, network label, transport mode, and quality mode you want to baseline first.
5. Keep [validation-baseline.md](/Users/angelonartey/Desktop/codex-remote/deskpilot/docs/validation-baseline.md) open so each run uses the same capture format.

## Baseline Capture
Use the helper below for every physical run:

```bash
node deskpilot/scripts/capture-host-baseline.mjs \
  --platform mac \
  --network "office wifi" \
  --transport webrtc \
  --quality balanced \
  --rtt 48 \
  --frame-delay 122 \
  --input-delay 41 \
  --resize "Pointer stayed aligned after a browser resize." \
  --scroll "Scroll felt natural in Finder and Safari." \
  --keyboard "US layout was correct for letters, symbols, and modifiers." \
  --reconnect "Recovered in under 2 seconds after a brief network drop." \
  --note "TURN relay was available." \
  --output deskpilot/docs/baselines/mac-office-wifi.md
```

## What Still Needs Real Host Checks
- Real network latency on a physical Mac host and a physical Windows host.
- Pointer alignment after browser resize and different display scaling values.
- Keyboard-layout edge cases outside the default US-style key map.
- Scroll feel, reconnect feel, and practical quality switching under real desktop load.
- Browser-to-host behavior when WebRTC cannot connect and the session falls back to websocket frames.

## Manual Mac Host Pass
1. Start the Mac host and confirm the host shell reports live capture and control readiness.
2. Open the browser remote-control screen and confirm the first live video appears quickly.
3. Move the pointer, type a short key sequence, and confirm the host reacts without visible state drift.
4. Resize the browser viewer and confirm the pointer stays aligned with the host display.
5. Switch between low, balanced, and high quality while watching session copy, frame smoothness, and quality recovery.
6. Disconnect the browser or network briefly, then confirm reconnect state is visible and the session recovers or falls back cleanly.
7. Record RTT, frame delay, input delay, resize feel, scroll feel, keyboard mapping, and reconnect notes with the baseline helper.

## Manual Windows Host Pass
1. Start the Windows host and confirm the host shell reports live capture and control readiness.
2. Open the browser remote-control screen and confirm the first live video appears quickly.
3. Test pointer movement, click precision, scroll feel, and a short keyboard sequence.
4. Resize the browser viewer and confirm pointer alignment survives Windows display scaling.
5. Switch quality modes and confirm the session stays readable without raw debug output.
6. Force a reconnect or brief disconnect and confirm the session recovers or falls back cleanly.
7. Record RTT, frame delay, input delay, resize feel, scroll feel, keyboard mapping, and reconnect notes with the baseline helper.

## Reconnect And Relay Checks
1. Run one pass with WebRTC on the direct path.
2. Run one pass with TURN relay available and note whether quality or latency changes materially.
3. Force a short disconnect while a viewer is attached and confirm the host renegotiates without leaving control stuck.
4. If the session falls back to websocket frames, confirm the viewer explains that state plainly and still lets the operator recover.
