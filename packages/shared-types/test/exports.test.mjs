import assert from "node:assert/strict";
import test from "node:test";

import {
  createPlainEnglishResult,
  devicePlatforms,
  deviceStatuses,
  isTerminalQueueItemStatus,
  isTerminalSessionStatus,
  isTerminalUploadStatus,
  queueItemStatuses,
  resultKinds,
  sessionModes,
  sessionStatuses,
  uploadStatuses
} from "../src/index.js";

test("shared vocabulary exports the expected surface", () => {
  assert.ok(devicePlatforms.includes("mac"));
  assert.ok(deviceStatuses.includes("needs_attention"));
  assert.ok(queueItemStatuses.includes("waiting_on_owner"));
  assert.ok(sessionStatuses.includes("reconnecting"));
  assert.ok(sessionModes.includes("remote_control"));
  assert.ok(uploadStatuses.includes("uploading"));
  assert.ok(resultKinds.includes("warning"));
});

test("plain-English results use stable defaults", () => {
  const result = createPlainEnglishResult({
    title: "Connection lost",
    message: "DeskPilot will keep trying for a moment."
  });

  assert.deepEqual(result, {
    kind: "info",
    title: "Connection lost",
    message: "DeskPilot will keep trying for a moment.",
    nextStep: null,
    details: []
  });
});

test("terminal helpers stay narrow and predictable", () => {
  assert.equal(isTerminalQueueItemStatus("completed"), true);
  assert.equal(isTerminalQueueItemStatus("in_progress"), false);
  assert.equal(isTerminalSessionStatus("failed"), true);
  assert.equal(isTerminalSessionStatus("active"), false);
  assert.equal(isTerminalUploadStatus("available"), true);
  assert.equal(isTerminalUploadStatus("uploading"), false);
});
