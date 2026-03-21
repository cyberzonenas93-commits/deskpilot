import assert from "node:assert/strict";
import test from "node:test";

import {
  createMacPermissionChecklist,
  renderMacDesktopProductShell
} from "../src/product-shell.js";

test("mac desktop shell welcome state feels product-like", () => {
  const html = renderMacDesktopProductShell({
    view: "welcome"
  });

  assert.match(html, /DeskPilot for Mac/);
  assert.match(html, /Keep this Mac ready without extra setup noise/);
  assert.match(html, /data-action="desktop-open-auth"/);
});

test("mac desktop shell ready state shows calm host status", () => {
  const html = renderMacDesktopProductShell({
    view: "ready",
    account: {
      label: "Support desk",
      email: "avery@example.com"
    },
    device: {
      label: "Front Desk Mac",
      status: "online"
    },
    deviceLabel: "Front Desk Mac",
    permissions: createMacPermissionChecklist({
      screen: true,
      input: true,
      fileBrowser: true
    }),
    hostStatus: {
      stateLabel: "ready",
      message: "This Mac is linked and ready.",
      kind: "success"
    }
  });

  assert.match(html, /DeskPilot is ready on this Mac/);
  assert.match(html, /Front Desk Mac/);
  assert.match(html, /Background/);
});

test("mac desktop auth defaults to a real log-in view", () => {
  const html = renderMacDesktopProductShell({
    view: "auth",
    authForm: {
      mode: "log_in"
    }
  });

  assert.match(html, /Log in to your DeskPilot account/);
  assert.match(html, /data-action="desktop-open-log-in"/);
  assert.match(html, /data-action="desktop-open-sign-up"/);
  assert.match(html, /data-action="desktop-log-in"/);
  assert.doesNotMatch(html, /Confirm password/);
  assert.doesNotMatch(html, /Your name/);
});

test("mac desktop auth shows account-creation fields only in sign-up mode", () => {
  const html = renderMacDesktopProductShell({
    view: "auth",
    authForm: {
      mode: "sign_up"
    }
  });

  assert.match(html, /Create your DeskPilot account/);
  assert.match(html, /data-action="desktop-sign-up"/);
  assert.match(html, /Confirm password/);
  assert.match(html, /Your name/);
});
