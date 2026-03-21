import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluatePermissions,
  permissionCapabilities,
  permissionStates
} from "../src/index.js";

test("permissions engine exposes the expected vocabulary", () => {
  assert.ok(permissionCapabilities.includes("screen"));
  assert.ok(permissionCapabilities.includes("microphone"));
  assert.ok(permissionStates.includes("allowed"));
  assert.ok(permissionStates.includes("degraded"));
  assert.ok(permissionStates.includes("blocked"));
});

test("permissions default to full access when nothing is blocked", () => {
  const result = evaluatePermissions({ platform: "mac" });

  assert.equal(result.state, "allowed");
  assert.equal(result.fullAccessEnabledByDefault, true);
  assert.equal(result.notice.kind, "success");
});

test("missing optional capabilities degrade the session notice", () => {
  const result = evaluatePermissions({
    platform: "windows",
    checks: { clipboard: false, microphone: false }
  });

  assert.equal(result.state, "degraded");
  assert.deepEqual(result.missingOptional, ["clipboard", "microphone"]);
  assert.equal(result.notice.kind, "info");
});

test("missing primary capabilities block the session notice", () => {
  const result = evaluatePermissions({
    platform: "mac",
    checks: { input: false }
  });

  assert.equal(result.state, "blocked");
  assert.deepEqual(result.missingPrimary, ["input"]);
  assert.equal(result.notice.kind, "warning");
});
