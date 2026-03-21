export const designTokens = Object.freeze({
  colors: {
    background: "#0b1220",
    backgroundRaised: "#101a2d",
    backgroundSoft: "#16233a",
    border: "rgba(148, 176, 229, 0.14)",
    borderStrong: "rgba(148, 176, 229, 0.24)",
    text: "#f5f8ff",
    textMuted: "#9aa8c0",
    textSoft: "#cad5e6",
    accentStart: "#4d88ff",
    accentEnd: "#7fb8ff",
    success: "#69b48f",
    warning: "#d6a15a",
    error: "#d67e7e"
  },
  radius: {
    medium: "14px",
    large: "18px",
    xlarge: "24px"
  },
  spacing: {
    xs: "6px",
    sm: "10px",
    md: "14px",
    lg: "18px",
    xl: "24px",
    xxl: "32px"
  }
});

const baseStyles = `
  :root {
    color-scheme: dark;
    font-family: "SF Pro Text", "Inter", "Segoe UI", "Helvetica Neue", sans-serif;
    background: ${designTokens.colors.background};
    color: ${designTokens.colors.text};
    accent-color: ${designTokens.colors.accentStart};
    --dp-bg: ${designTokens.colors.background};
    --dp-bg-raised: ${designTokens.colors.backgroundRaised};
    --dp-bg-soft: ${designTokens.colors.backgroundSoft};
    --dp-card: rgba(16, 26, 45, 0.88);
    --dp-card-strong: rgba(19, 31, 53, 0.96);
    --dp-border: ${designTokens.colors.border};
    --dp-border-strong: ${designTokens.colors.borderStrong};
    --dp-text: ${designTokens.colors.text};
    --dp-text-muted: ${designTokens.colors.textMuted};
    --dp-text-soft: ${designTokens.colors.textSoft};
    --dp-accent-start: ${designTokens.colors.accentStart};
    --dp-accent-end: ${designTokens.colors.accentEnd};
    --dp-success: ${designTokens.colors.success};
    --dp-warning: ${designTokens.colors.warning};
    --dp-error: ${designTokens.colors.error};
    --dp-radius-md: ${designTokens.radius.medium};
    --dp-radius-lg: ${designTokens.radius.large};
    --dp-radius-xl: ${designTokens.radius.xlarge};
  }

  * {
    box-sizing: border-box;
  }

  body {
    margin: 0;
    background:
      radial-gradient(circle at top center, rgba(77, 136, 255, 0.12), transparent 24%),
      radial-gradient(circle at bottom right, rgba(127, 184, 255, 0.08), transparent 26%),
      linear-gradient(180deg, #0b1220 0%, #0d1626 42%, #101a2d 100%);
    color: var(--dp-text);
  }

  a,
  button,
  input,
  select,
  textarea {
    font: inherit;
  }

  .dp-screen {
    min-height: 100vh;
    min-height: 100dvh;
    padding: 18px 14px 44px;
  }

  .dp-shell {
    max-width: 620px;
    margin: 0 auto;
    display: grid;
    gap: 16px;
  }

  .dp-shell--wide {
    max-width: 1100px;
    align-items: start;
  }

  .dp-shell--wide > .dp-card--hero,
  .dp-shell--wide > .dp-nav,
  .dp-shell--wide > .dp-banner-strip,
  .dp-shell--wide > .dp-stat-grid {
    grid-column: 1 / -1;
  }

  .dp-shell > * {
    min-width: 0;
  }

  .dp-card {
    background: linear-gradient(180deg, rgba(20, 31, 52, 0.94) 0%, rgba(13, 21, 37, 0.92) 100%);
    border: 1px solid var(--dp-border);
    border-radius: var(--dp-radius-xl);
    padding: 18px;
    box-shadow: 0 14px 40px rgba(3, 8, 18, 0.18);
    backdrop-filter: blur(14px);
  }

  .dp-card--hero {
    padding: 20px 18px;
    background:
      radial-gradient(circle at top right, rgba(127, 184, 255, 0.14), transparent 34%),
      linear-gradient(180deg, rgba(22, 35, 58, 0.96) 0%, rgba(11, 18, 32, 0.98) 100%);
    border-color: var(--dp-border-strong);
  }

  .dp-card--notice {
    position: relative;
    overflow: hidden;
  }

  .dp-card--notice::before {
    content: "";
    position: absolute;
    inset: 0 auto 0 0;
    width: 3px;
    background: linear-gradient(180deg, var(--dp-accent-start), var(--dp-accent-end));
  }

  .dp-card--warning::before {
    background: linear-gradient(180deg, rgba(214, 161, 90, 0.96), rgba(214, 161, 90, 0.52));
  }

  .dp-card--error::before {
    background: linear-gradient(180deg, rgba(214, 126, 126, 0.96), rgba(214, 126, 126, 0.52));
  }

  .dp-brand {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 18px;
  }

  .dp-brand__mark {
    width: 54px;
    height: 54px;
    border-radius: 18px;
    display: block;
    border: 1px solid rgba(148, 176, 229, 0.14);
    background: rgba(11, 18, 32, 0.4);
  }

  .dp-brand__label {
    display: grid;
    gap: 4px;
  }

  .dp-brand__name {
    margin: 0;
    font-size: 17px;
    font-weight: 650;
    letter-spacing: -0.02em;
    color: var(--dp-text);
  }

  .dp-brand__eyebrow,
  .dp-eyebrow {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--dp-text-muted);
  }

  .dp-title {
    margin: 0 0 10px;
    font-size: clamp(30px, 5vw, 40px);
    line-height: 1.02;
    letter-spacing: -0.05em;
    color: var(--dp-text);
  }

  .dp-copy,
  .dp-support {
    margin: 0;
    color: var(--dp-text-soft);
  }

  .dp-copy {
    font-size: 15px;
    line-height: 1.6;
  }

  .dp-support,
  .dp-row__meta {
    font-size: 13px;
    line-height: 1.55;
    color: var(--dp-text-muted);
  }

  .dp-copy + .dp-support,
  .dp-title + .dp-support {
    margin-top: 8px;
  }

  .dp-list {
    display: grid;
    gap: 12px;
  }

  .dp-row {
    display: grid;
    gap: 10px;
  }

  .dp-row__top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .dp-row__title {
    display: grid;
    gap: 4px;
    min-width: 0;
  }

  .dp-row__label {
    margin: 0;
    font-size: 16px;
    line-height: 1.25;
    font-weight: 620;
    color: var(--dp-text);
  }

  .dp-row__actions,
  .dp-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .dp-actions {
    margin-top: 14px;
  }

  .dp-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: 0 16px;
    border: 0;
    border-radius: 14px;
    background: linear-gradient(135deg, var(--dp-accent-start), var(--dp-accent-end));
    color: #f8fbff;
    font-size: 14px;
    font-weight: 640;
    text-decoration: none;
    cursor: pointer;
    transition: transform 120ms ease, opacity 120ms ease, filter 120ms ease;
  }

  .dp-button:hover,
  .dp-button:focus-visible {
    transform: translateY(-1px);
    filter: brightness(1.04);
    outline: none;
  }

  .dp-button:disabled {
    cursor: default;
    opacity: 0.62;
    transform: none;
    filter: none;
  }

  .dp-button--secondary {
    background: rgba(23, 36, 59, 0.94);
    color: var(--dp-text-soft);
    border: 1px solid var(--dp-border);
  }

  .dp-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: fit-content;
    min-height: 28px;
    padding: 0 10px;
    border-radius: 999px;
    background: rgba(127, 184, 255, 0.12);
    color: #d8e7ff;
    border: 1px solid rgba(127, 184, 255, 0.18);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .dp-badge--success {
    background: rgba(105, 180, 143, 0.12);
    color: #c9f0dc;
    border-color: rgba(105, 180, 143, 0.18);
  }

  .dp-badge--warning {
    background: rgba(214, 161, 90, 0.12);
    color: #f5dfb9;
    border-color: rgba(214, 161, 90, 0.18);
  }

  .dp-badge--error {
    background: rgba(214, 126, 126, 0.12);
    color: #ffdcdc;
    border-color: rgba(214, 126, 126, 0.18);
  }

  .dp-badge--muted {
    background: rgba(154, 168, 192, 0.12);
    color: var(--dp-text-muted);
    border-color: rgba(154, 168, 192, 0.18);
  }

  .dp-card--linked {
    color: inherit;
    text-decoration: none;
    transition: transform 120ms ease, border-color 120ms ease, background 120ms ease;
  }

  .dp-card--linked:hover,
  .dp-card--linked:focus-visible {
    transform: translateY(-1px);
    border-color: var(--dp-border-strong);
    background: linear-gradient(180deg, rgba(22, 35, 58, 0.98) 0%, rgba(15, 24, 41, 0.98) 100%);
    outline: none;
  }

  .dp-detail {
    overflow: hidden;
  }

  .dp-detail__summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    list-style: none;
    cursor: pointer;
  }

  .dp-detail__summary::-webkit-details-marker {
    display: none;
  }

  .dp-detail__summary::after {
    content: "Open";
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 28px;
    padding: 0 10px;
    border-radius: 999px;
    background: rgba(23, 36, 59, 0.94);
    color: var(--dp-text-soft);
    border: 1px solid var(--dp-border);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .dp-detail[open] .dp-detail__summary::after {
    content: "Hide";
  }

  .dp-detail__body {
    display: grid;
    gap: 12px;
    margin-top: 14px;
  }

  .dp-detail__list {
    display: grid;
    gap: 8px;
    margin: 0;
    padding-left: 18px;
    color: var(--dp-text-soft);
    font-size: 14px;
    line-height: 1.55;
  }

  .dp-stat-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .dp-stat {
    background: rgba(16, 26, 45, 0.84);
    border: 1px solid var(--dp-border);
    border-radius: var(--dp-radius-lg);
    padding: 14px;
    display: grid;
    gap: 6px;
  }

  .dp-stat__value {
    margin: 0;
    font-size: 24px;
    line-height: 1;
    letter-spacing: -0.04em;
    color: var(--dp-text);
    font-weight: 650;
  }

  .dp-stat__label {
    margin: 0;
    font-size: 12px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--dp-text-muted);
  }

  .dp-stat__copy {
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--dp-text-soft);
  }

  .dp-nav {
    display: flex;
    gap: 10px;
    overflow-x: auto;
    padding-bottom: 2px;
    scrollbar-width: none;
  }

  .dp-nav::-webkit-scrollbar {
    display: none;
  }

  .dp-nav__link {
    display: inline-flex;
    align-items: center;
    min-height: 38px;
    padding: 0 14px;
    border-radius: 999px;
    background: rgba(20, 31, 52, 0.72);
    border: 1px solid var(--dp-border);
    color: var(--dp-text-muted);
    text-decoration: none;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }

  .dp-nav__link--active {
    background: linear-gradient(135deg, rgba(77, 136, 255, 0.2), rgba(127, 184, 255, 0.1));
    color: var(--dp-text);
    border-color: rgba(127, 184, 255, 0.24);
  }

  .dp-section-head {
    display: grid;
    gap: 8px;
    margin-bottom: 14px;
  }

  .dp-section-head__title {
    margin: 0;
    font-size: 22px;
    line-height: 1.08;
    letter-spacing: -0.04em;
    color: var(--dp-text);
  }

  .dp-section-head__copy {
    margin: 0;
    font-size: 14px;
    line-height: 1.6;
    color: var(--dp-text-soft);
  }

  .dp-field {
    display: grid;
    gap: 8px;
  }

  .dp-field + .dp-field {
    margin-top: 14px;
  }

  .dp-field__label {
    font-size: 13px;
    font-weight: 620;
    color: var(--dp-text-soft);
  }

  .dp-input,
  .dp-select,
  .dp-textarea,
  .dp-file {
    width: 100%;
    border-radius: 16px;
    border: 1px solid var(--dp-border);
    background: rgba(8, 15, 28, 0.74);
    color: var(--dp-text);
    padding: 13px 14px;
    outline: none;
    transition: border-color 120ms ease, background 120ms ease;
  }

  .dp-input::placeholder,
  .dp-textarea::placeholder {
    color: var(--dp-text-muted);
  }

  .dp-input:focus,
  .dp-select:focus,
  .dp-textarea:focus,
  .dp-file:focus,
  .dp-field:focus-within .dp-input,
  .dp-field:focus-within .dp-select,
  .dp-field:focus-within .dp-textarea,
  .dp-field:focus-within .dp-file {
    border-color: rgba(127, 184, 255, 0.34);
    background: rgba(12, 21, 37, 0.94);
  }

  .dp-textarea {
    min-height: 152px;
    resize: vertical;
    line-height: 1.55;
  }

  .dp-surface {
    position: relative;
    overflow: hidden;
    border-radius: 24px;
    border: 1px solid var(--dp-border);
    background:
      radial-gradient(circle at top right, rgba(127, 184, 255, 0.08), transparent 28%),
      linear-gradient(180deg, rgba(20, 31, 52, 0.96) 0%, rgba(10, 18, 31, 0.96) 100%);
  }

  .dp-surface__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .dp-surface__body {
    position: relative;
    min-height: 240px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 18px;
  }

  .dp-viewer__video,
  .dp-viewer__frame {
    width: 100%;
    height: auto;
    max-height: 60vh;
    object-fit: contain;
    border-radius: 18px;
    background: rgba(4, 9, 18, 0.72);
  }

  .dp-viewer__placeholder {
    max-width: 320px;
    text-align: center;
    color: var(--dp-text-muted);
    font-size: 14px;
    line-height: 1.6;
  }

  .dp-divider {
    height: 1px;
    border: 0;
    background: var(--dp-border);
    margin: 0;
  }

  @media (min-width: 760px) {
    .dp-screen {
      padding: 28px 22px 54px;
    }

    .dp-shell--wide {
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr);
    }

    .dp-card,
    .dp-card--hero {
      padding: 22px;
    }

    .dp-title {
      margin-bottom: 12px;
    }

    .dp-stat-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
`;

export function renderPageShell({
  eyebrow,
  title,
  intro,
  sections = [],
  viewport = "mobile"
}) {
  const shellClass = viewport === "wide" ? "dp-shell dp-shell--wide" : "dp-shell";

  return `
    <style>${baseStyles}</style>
    <main class="dp-screen">
      <section class="${shellClass}">
        <header class="dp-card dp-card--hero">
          ${renderBrandMark({
            eyebrow
          })}
          <h1 class="dp-title">${escapeHtml(title)}</h1>
          ${intro ? `<p class="dp-copy">${escapeHtml(intro)}</p>` : ""}
        </header>
        ${sections.join("")}
      </section>
    </main>
  `.trim();
}

export function renderNoticeBanner({
  kind = "success",
  eyebrow = "DeskPilot update",
  title,
  message,
  nextStep = null
}) {
  const toneClass =
    kind === "warning" ? "dp-card dp-card--notice dp-card--warning" : kind === "error"
      ? "dp-card dp-card--notice dp-card--error"
      : "dp-card dp-card--notice";

  return `
    <section class="${toneClass}">
      <p class="dp-eyebrow">${escapeHtml(eyebrow)}</p>
      <h2 class="dp-title">${escapeHtml(title)}</h2>
      <p class="dp-copy">${escapeHtml(message)}</p>
      ${nextStep ? `<p class="dp-support">${escapeHtml(nextStep)}</p>` : ""}
    </section>
  `.trim();
}

export function renderPromptCard({
  eyebrow = "Prompt",
  title,
  prompt,
  primaryAction,
  secondaryAction = null,
  primaryHref = null,
  secondaryHref = null
}) {
  return `
    <section class="dp-card">
      <p class="dp-eyebrow">${escapeHtml(eyebrow)}</p>
      <h2 class="dp-title">${escapeHtml(title)}</h2>
      <p class="dp-copy">${escapeHtml(prompt)}</p>
      <div class="dp-actions">
        ${renderAction(primaryAction, primaryHref)}
        ${secondaryAction ? renderAction(secondaryAction, secondaryHref, true) : ""}
      </div>
    </section>
  `.trim();
}

export function renderListRow({
  label,
  supportingText,
  badge = null,
  meta = null,
  href = null
}) {
  const badgeMarkup = badge
    ? `<span class="dp-badge ${badgeToneClass(badge)}">${escapeHtml(badge)}</span>`
    : "";
  const content = `
    <article class="dp-card dp-row">
      <div class="dp-row__top">
        <div class="dp-row__title">
          <p class="dp-row__label">${escapeHtml(label)}</p>
          ${meta ? `<p class="dp-row__meta">${escapeHtml(meta)}</p>` : ""}
        </div>
        ${badgeMarkup}
      </div>
      <p class="dp-support">${escapeHtml(supportingText)}</p>
    </article>
  `.trim();

  if (!href) {
    return content;
  }

  return content
    .replace('<article class="dp-card dp-row">', `<a class="dp-card dp-row dp-card--linked" href="${escapeAttribute(href)}">`)
    .replace("</article>", "</a>");
}

export function renderList({ rows }) {
  return `<section class="dp-list">${rows.join("")}</section>`;
}

export function renderSessionCard({
  title,
  message,
  status,
  nextAction = null
}) {
  return `
    <section class="dp-card">
      <p class="dp-eyebrow">Session</p>
      <div class="dp-row__top">
        <h2 class="dp-title" style="margin-bottom: 0;">${escapeHtml(title)}</h2>
        <span class="dp-badge ${badgeToneClass(status)}">${escapeHtml(status)}</span>
      </div>
      <p class="dp-copy">${escapeHtml(message)}</p>
      ${nextAction ? `<p class="dp-support">${escapeHtml(nextAction)}</p>` : ""}
    </section>
  `.trim();
}

export function renderDisclosure({
  eyebrow = "More detail",
  title = "More detail",
  summary,
  details = []
}) {
  const normalizedDetails = details.filter(Boolean);

  if (!summary && normalizedDetails.length === 0) {
    return "";
  }

  return `
    <details class="dp-card dp-detail">
      <summary class="dp-detail__summary">
        <span>
          <span class="dp-eyebrow">${escapeHtml(eyebrow)}</span>
          <strong class="dp-row__label">${escapeHtml(title)}</strong>
        </span>
      </summary>
      <div class="dp-detail__body">
        ${summary ? `<p class="dp-copy">${escapeHtml(summary)}</p>` : ""}
        ${normalizedDetails.length ? `<ul class="dp-detail__list">${normalizedDetails.map((detail) => `<li>${escapeHtml(detail)}</li>`).join("")}</ul>` : ""}
      </div>
    </details>
  `.trim();
}

export function renderMetricGrid({
  items = []
}) {
  if (!items.length) {
    return "";
  }

  return `
    <section class="dp-stat-grid">
      ${items.map((item) => `
        <article class="dp-stat">
          <p class="dp-stat__label">${escapeHtml(item.label)}</p>
          <p class="dp-stat__value">${escapeHtml(item.value)}</p>
          ${item.supportingText ? `<p class="dp-stat__copy">${escapeHtml(item.supportingText)}</p>` : ""}
        </article>
      `).join("")}
    </section>
  `.trim();
}

function renderBrandMark({
  eyebrow
}) {
  return `
    <div class="dp-brand">
      <img class="dp-brand__mark" src="/brand/icon.svg" alt="DeskPilot brand mark" />
      <div class="dp-brand__label">
        <p class="dp-brand__name">DeskPilot</p>
        <p class="dp-brand__eyebrow">${escapeHtml(eyebrow || "Live workspace")}</p>
      </div>
    </div>
  `.trim();
}

function badgeToneClass(value) {
  const normalized = String(value || "").toLowerCase();

  if (["active", "connected", "online", "ready", "completed", "available", "success", "open"].some((entry) => normalized.includes(entry))) {
    return "dp-badge--success";
  }

  if (["warning", "reconnecting", "waiting", "pending", "limited", "retrying", "loading", "queued", "claimed", "needs_attention"].some((entry) => normalized.includes(entry))) {
    return "dp-badge--warning";
  }

  if (["error", "failed", "offline", "blocked", "denied", "stopped"].some((entry) => normalized.includes(entry))) {
    return "dp-badge--error";
  }

  if (["history", "feed", "home", "devices", "prompt", "session", "remote"].some((entry) => normalized.includes(entry))) {
    return "dp-badge--muted";
  }

  return "";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

function renderAction(label, href, secondary = false) {
  const className = secondary ? "dp-button dp-button--secondary" : "dp-button";

  if (href) {
    return `<a class="${className}" href="${escapeAttribute(href)}">${escapeHtml(label)}</a>`;
  }

  return `<button class="${className}" type="button">${escapeHtml(label)}</button>`;
}
