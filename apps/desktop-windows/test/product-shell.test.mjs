import assert from "node:assert/strict";
import test from "node:test";

import {
  createWindowsPermissionChecklist,
  renderWindowsDesktopProductShell
} from "../src/product-shell.js";

test("windows desktop shell welcome state feels product-like", () => {
  const html = renderWindowsDesktopProductShell({
    view: "welcome"
  });

  assert.match(html, /DeskPilot for Windows/);
  assert.match(html, /Keep this PC ready without hovering over it/);
  assert.match(html, /data-action="desktop-open-auth"/);
});

test("windows desktop shell ready state shows calm host status", () => {
  const html = renderWindowsDesktopProductShell({
    view: "ready",
    account: {
      label: "Support desk",
      email: "avery@example.com"
    },
    device: {
      label: "Back Office PC",
      status: "online"
    },
    deviceLabel: "Back Office PC",
    permissions: createWindowsPermissionChecklist({
      screen: true,
      input: true,
      fileBrowser: true
    }),
    hostStatus: {
      stateLabel: "ready",
      message: "This PC is linked and ready.",
      kind: "success"
    }
  });

  assert.match(html, /DeskPilot is ready on this PC/);
  assert.match(html, /Back Office PC/);
  assert.match(html, /tray icon/i);
});
