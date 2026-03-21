import assert from "node:assert/strict";
import test from "node:test";

import {
  renderList,
  renderListRow,
  renderNoticeBanner,
  renderPageShell,
  renderPromptCard,
  renderSessionCard
} from "../src/index.js";

test("mobile shell snapshot stays compact", () => {
  const html = renderPageShell({
    eyebrow: "DeskPilot",
    title: "Prompt help",
    intro: "Keep the next step simple.",
    sections: [
      renderNoticeBanner({
        title: "Full control is on",
        message: "Owners can always see the current permission state."
      })
    ],
    viewport: "mobile"
  });

  assert.match(html, /dp-shell/);
  assert.match(html, /<section class="dp-shell">/);
  assert.match(html, /Full control is on/);
});

test("wide shell snapshot adds a wider layout", () => {
  const html = renderPageShell({
    title: "Session monitor",
    sections: [
      renderPromptCard({
        title: "Explain the issue",
        prompt: "Tell DeskPilot what changed.",
        primaryAction: "Send"
      }),
      renderSessionCard({
        title: "Live support",
        message: "A specialist is ready to continue.",
        status: "ready"
      })
    ],
    viewport: "wide"
  });

  assert.match(html, /dp-shell--wide/);
  assert.match(html, /Explain the issue/);
  assert.match(html, /Live support/);
});

test("list primitives keep supporting text visible", () => {
  const html = renderList({
    rows: [
      renderListRow({
        label: "Front Desk Mac",
        supportingText: "Online and ready for a session.",
        badge: "online"
      })
    ]
  });

  assert.match(html, /Front Desk Mac/);
  assert.match(html, /Online and ready for a session/);
  assert.match(html, /online/);
});
