import { createPlainEnglishResult } from "../../shared-types/src/index.js";

export const permissionCapabilities = Object.freeze([
  "screen",
  "input",
  "file_browser",
  "clipboard",
  "microphone"
]);
export const primaryCapabilities = Object.freeze(["screen", "input"]);
export const optionalCapabilities = Object.freeze(["file_browser", "clipboard", "microphone"]);
export const permissionStates = Object.freeze(["allowed", "degraded", "blocked"]);

function normalizeChecks(checks = {}) {
  return Object.fromEntries(
    permissionCapabilities.map((capability) => [capability, checks[capability] !== false])
  );
}

export function evaluatePermissions({ platform, checks = {} }) {
  const normalizedChecks = normalizeChecks(checks);
  const missingPrimary = primaryCapabilities.filter((capability) => !normalizedChecks[capability]);
  const missingOptional = optionalCapabilities.filter((capability) => !normalizedChecks[capability]);

  if (missingPrimary.length > 0) {
    return {
      platform,
      state: "blocked",
      fullAccessEnabledByDefault: true,
      capabilities: capabilityStatuses(normalizedChecks),
      missingPrimary,
      missingOptional,
      notice: createPlainEnglishResult({
        kind: "warning",
        title: "Full control is turned on, but this device still needs permission.",
        message: `${platformLabel(platform)} needs ${humanList(missingPrimary)} before DeskPilot can fully help.`,
        nextStep: "Open the device permissions screen and allow the missing access.",
        details: []
      })
    };
  }

  if (missingOptional.length > 0) {
    return {
      platform,
      state: "degraded",
      fullAccessEnabledByDefault: true,
      capabilities: capabilityStatuses(normalizedChecks),
      missingPrimary,
      missingOptional,
      notice: createPlainEnglishResult({
        kind: "info",
        title: "Full control is on, with a few limits.",
        message: `${platformLabel(platform)} can start now, but ${humanList(missingOptional)} is still limited.`,
        nextStep: "You can continue now or turn on the remaining access for a smoother session.",
        details: []
      })
    };
  }

  return {
    platform,
    state: "allowed",
    fullAccessEnabledByDefault: true,
    capabilities: capabilityStatuses(normalizedChecks),
    missingPrimary,
    missingOptional,
    notice: createPlainEnglishResult({
      kind: "success",
      title: "Full control is on for this device.",
      message: `${platformLabel(platform)} is ready for prompting, remote control, and follow-up actions.`,
      nextStep: "You can start a session whenever you are ready.",
      details: []
    })
  };
}

export function evaluateFileBrowserPath({
  platform,
  checks = {},
  rootPaths = [],
  targetPath
}) {
  const permissionEvaluation = evaluatePermissions({ platform, checks });
  const normalizedRoots = rootPaths.map((path) => normalizePath(path)).filter(Boolean);
  const normalizedTarget = normalizePath(targetPath);

  if (permissionEvaluation.capabilities.file_browser !== "allowed") {
    return {
      allowed: false,
      reason: "permission_blocked",
      normalizedPath: normalizedTarget,
      allowedRoots: normalizedRoots,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "File browsing still needs permission",
        message: `${platformLabel(platform)} cannot open file browsing until that access is allowed.`,
        nextStep: "Turn on file browsing access for this device, then try again."
      })
    };
  }

  if (!normalizedTarget || hasTraversal(normalizedTarget)) {
    return {
      allowed: false,
      reason: "traversal_blocked",
      normalizedPath: normalizedTarget,
      allowedRoots: normalizedRoots,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "That path is outside the safe browsing area",
        message: "DeskPilot blocked this path because it tries to move outside the allowed folders.",
        nextStep: "Choose a path that stays inside one of the allowed folders."
      })
    };
  }

  if (!normalizedRoots.some((rootPath) => isInsideRoot(normalizedTarget, rootPath))) {
    return {
      allowed: false,
      reason: "path_blocked",
      normalizedPath: normalizedTarget,
      allowedRoots: normalizedRoots,
      result: createPlainEnglishResult({
        kind: "warning",
        title: "That folder is not available for browsing",
        message: "DeskPilot only exposes the allowed host folders instead of the whole filesystem.",
        nextStep: "Choose a file path that starts inside one of the allowed folders."
      })
    };
  }

  return {
    allowed: true,
    reason: "allowed",
    normalizedPath: normalizedTarget,
    allowedRoots: normalizedRoots,
    result: createPlainEnglishResult({
      kind: "success",
      title: "This path is ready to browse",
      message: `${platformLabel(platform)} can browse this path because it stays inside the allowed folders.`,
      nextStep: "Open the folder and keep browsing within the same safe area."
    })
  };
}

function capabilityStatuses(checks) {
  return Object.fromEntries(
    permissionCapabilities.map((capability) => [
      capability,
      checks[capability] ? "allowed" : primaryCapabilities.includes(capability) ? "blocked" : "degraded"
    ])
  );
}

function humanList(values) {
  if (values.length === 1) {
    return values[0].replaceAll("_", " ");
  }

  const allButLast = values.slice(0, -1).map((value) => value.replaceAll("_", " "));
  const last = values.at(-1).replaceAll("_", " ");
  return `${allButLast.join(", ")} and ${last}`;
}

function platformLabel(platform) {
  if (platform === "mac") {
    return "This Mac";
  }

  if (platform === "windows") {
    return "This Windows PC";
  }

  return "This device";
}

function normalizePath(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  const normalized = value
    .replaceAll("\\", "/")
    .replace(/\/+/g, "/")
    .replace(/\/$/, "");

  return normalized || "/";
}

function hasTraversal(path) {
  return path.split("/").some((segment) => segment === "..");
}

function isInsideRoot(targetPath, rootPath) {
  return targetPath === rootPath || targetPath.startsWith(`${rootPath}/`);
}
