# DeskPilot Validation Baseline

Use `node deskpilot/scripts/capture-host-baseline.mjs` to record one comparable host-validation report for each Mac and Windows pass.

## Suggested Fields
- Platform
- Network
- Transport
- Quality mode
- RTT
- Frame delay
- Input delay
- Resize result
- Scroll result
- Keyboard result
- Reconnect result
- Free-form operator notes

## Example

```bash
node deskpilot/scripts/capture-host-baseline.mjs \
  --platform mac \
  --network office-wifi \
  --transport webrtc \
  --quality balanced \
  --rtt 58ms \
  --frame-delay 124ms \
  --input-delay 32ms \
  --resize good \
  --scroll good \
  --keyboard good \
  --reconnect recovered \
  --note "Pointer stayed aligned after browser resize." \
  --note "One reconnect took about two seconds."
```
