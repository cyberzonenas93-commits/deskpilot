# DeskPilot UI System

## Purpose
DeskPilot uses a calm dark interface derived directly from the DeskPilot icon pack in `deskpilot/deskpilot_icon_pack.zip`. The product should feel minimal, premium, modern, and fast without slipping into a dashboard-heavy style.

## Brand Source
- Source assets live in `/Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web/assets/brand/`.
- `icon.svg` is the primary brand mark.
- App icons, manifest icons, and splash-facing assets come from the shipped icon pack rather than ad hoc exports.
- The rounded square, deep navy surface, and white cursor arrow define the visual language: one quiet focal point, minimal ornament, and clean contrast.

## Design Principles
- Reduce every screen to the next useful action.
- Keep the first read plain-English and scannable.
- Use spacing and layering before borders and shadows.
- Use accent color sparingly for primary actions and active state.
- Keep remote control visually quiet so the live content stays primary.
- Keep technical detail behind disclosures instead of mixing it into the main flow.

## Core Tokens

### Color
- Background: `#0b1220`
- Raised background: `#101a2d`
- Soft background: `#16233a`
- Primary text: `#f5f8ff`
- Muted text: `#9aa8c0`
- Soft text: `#cad5e6`
- Accent gradient: `#4d88ff` to `#7fb8ff`
- Success: `#69b48f`
- Warning: `#d6a15a`
- Error: `#d67e7e`

### Radius
- Medium: `14px`
- Large: `18px`
- Extra large: `24px`

### Spacing
- XS: `6px`
- SM: `10px`
- MD: `14px`
- LG: `18px`
- XL: `24px`
- XXL: `32px`

### Typography
- Font stack: `SF Pro Text`, `Inter`, `Segoe UI`, `Helvetica Neue`, `sans-serif`
- Titles are bold, tight, and short.
- Supporting text stays muted and readable.
- Long explanatory blocks should be avoided in favor of short guidance and expandable detail.

## Layout System
- Mobile-first single-column layout is the default.
- Wide layout expands into a restrained two-column shell only when the content benefits from it.
- Cards stack with generous vertical rhythm.
- Navigation uses low-chrome pills instead of sidebar chrome.

## Shared Components

### Shell
- `renderPageShell` provides the full-screen dark background, hero header, and brand mark.
- The page shell automatically uses `/brand/icon.svg` so the live product always inherits the icon pack.

### Cards
- `dp-card` is the default soft container for prompts, devices, sessions, and files.
- `dp-card--hero` is reserved for the page header.
- `dp-card--notice` handles success, warning, and error notices with a slim accent rail instead of heavy decoration.

### Section Head
- `dp-section-head` groups the eyebrow, title, and plain-English intro for each screen block.
- Every major screen section should lead with one clear heading and one short supporting sentence.

### Navigation
- `dp-nav` and `dp-nav__link` provide pill navigation.
- Active state uses a restrained accent wash rather than a loud highlight.

### Buttons
- Primary actions use the soft blue gradient.
- Secondary actions use the quieter raised dark surface.
- Buttons should read like user actions, not system operations.

### Fields
- `dp-field`, `dp-select`, `dp-textarea`, `dp-input`, and `dp-file` keep large touch targets and visible focus without bright borders.
- Prompt and upload flows should keep one action per section.

### Status
- `dp-badge` handles connected, offline, running, reconnecting, and related state in a lightweight chip.
- The chip should support the row, not dominate it.

### Lists
- `renderList` and `renderListRow` are used for device rows, session rows, feed updates, and saved files.
- The title line should always remain the scannable first read.

### Metrics
- `renderMetricGrid` is reserved for short account-level summary numbers.
- Metrics should remain compact and should never replace the plain-English screen summary.

### Detail
- `renderDisclosure` is the default place for ids, timestamps, transport notes, and other lower-priority technical detail.

### Viewer Surface
- `dp-surface`, `dp-surface__body`, `dp-viewer__video`, `dp-viewer__frame`, and `dp-viewer__placeholder` define the remote-control media surface.
- Viewer controls stay above or below the live surface, never over it unless absolutely necessary.

## Screen Rules

### Device List
- One row per device.
- Status is short and human.
- Uploads stay on the same route but remain secondary to the device list.

### Prompt Screen
- Lead with the request box, not the system state.
- The first message should feel conversational.
- Queue status stays short and plain-English.

### Feed
- Replies and progress updates stay above linked files.
- Saved files are visible but clearly secondary.

### Session History
- Most recent session first.
- One summary line per session before any deeper detail.

### Session Screen
- Session summary and saved files live together.
- Remote control is linked out as a separate action, not embedded into the same workflow.

### Remote Control
- The screen should feel almost empty around the live content.
- Show quality, control mode, and live-view state in a small summary block.
- Keep the viewer surface dominant.

## Motion
- Use subtle fade, slide, and scale only when it improves clarity.
- Avoid decorative motion or attention-seeking transitions.

## Accessibility And Readability
- Keep contrast high enough for long sessions.
- Keep controls finger-friendly on mobile.
- Maintain clear focus states for browser keyboard use.
- Avoid hiding critical state behind color alone.

## What This System Avoids
- Loud multi-color gradients
- Heavy shadows
- Dense dashboard chrome
- Log-heavy primary screens
- Technical labels as the first read

## Shipped Example Screens
- Device list: live linked devices plus owner-safe uploads.
- Prompt screen: plain-English request composer with latest queue status.
- Remote control screen: quiet control summary plus live viewer surface.
- Session history: recent help sessions with short summaries and linked artifacts.

## Source Of Truth
- Shared visual tokens and primitives live in `/Users/angelonartey/Desktop/codex-remote/deskpilot/packages/ui/src/index.js`.
- Live browser screen composition lives in `/Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web/src/browser-runtime.js`.
- Brand assets live in `/Users/angelonartey/Desktop/codex-remote/deskpilot/apps/web/assets/brand/`.
