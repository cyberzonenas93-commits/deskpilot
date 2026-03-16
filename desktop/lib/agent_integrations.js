const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const AI_APPLICATION_CATALOG = [
  {
    id: "cursor",
    displayName: "Cursor",
    family: "vscode",
    aiMode: "Built-in agent",
    matchers: ["cursor"],
    promptAliases: ["cursor"],
    cliCandidates: ["cursor"],
    supportsWorkspaceOpen: true,
    rank: 10,
  },
  {
    id: "windsurf",
    displayName: "Windsurf",
    family: "vscode",
    aiMode: "Built-in agent",
    matchers: ["windsurf"],
    promptAliases: ["windsurf"],
    cliCandidates: ["windsurf"],
    supportsWorkspaceOpen: true,
    rank: 20,
  },
  {
    id: "vscode",
    displayName: "Visual Studio Code",
    family: "vscode",
    aiMode: "AI extensions",
    matchers: ["visual studio code"],
    promptAliases: ["visual studio code", "vs code", "vscode"],
    cliCandidates: ["code"],
    supportsWorkspaceOpen: true,
    rank: 30,
  },
  {
    id: "vscode-insiders",
    displayName: "Visual Studio Code - Insiders",
    family: "vscode",
    aiMode: "AI extensions",
    matchers: ["visual studio code insiders", "visual studio code - insiders"],
    promptAliases: [
      "visual studio code insiders",
      "vs code insiders",
      "vscode insiders",
    ],
    cliCandidates: ["code-insiders"],
    supportsWorkspaceOpen: true,
    rank: 35,
  },
  {
    id: "vscodium",
    displayName: "VSCodium",
    family: "vscode",
    aiMode: "AI extensions",
    matchers: ["vscodium"],
    promptAliases: ["vscodium"],
    cliCandidates: ["codium"],
    supportsWorkspaceOpen: true,
    rank: 40,
  },
  {
    id: "zed",
    displayName: "Zed",
    family: "zed",
    aiMode: "Built-in assistant",
    matchers: ["zed"],
    promptAliases: ["zed"],
    cliCandidates: ["zed"],
    supportsWorkspaceOpen: true,
    rank: 50,
  },
  {
    id: "trae",
    displayName: "Trae",
    family: "vscode",
    aiMode: "Built-in agent",
    matchers: ["trae"],
    promptAliases: ["trae"],
    cliCandidates: ["trae"],
    supportsWorkspaceOpen: true,
    rank: 60,
  },
  {
    id: "fleet",
    displayName: "JetBrains Fleet",
    family: "jetbrains",
    aiMode: "Built-in AI",
    matchers: ["jetbrains fleet", "fleet"],
    promptAliases: ["jetbrains fleet", "fleet"],
    cliCandidates: ["fleet"],
    supportsWorkspaceOpen: true,
    rank: 70,
  },
  {
    id: "android-studio",
    displayName: "Android Studio",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["android studio"],
    promptAliases: ["android studio"],
    cliCandidates: ["studio"],
    supportsWorkspaceOpen: true,
    rank: 80,
  },
  {
    id: "intellij-idea",
    displayName: "IntelliJ IDEA",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["intellij idea", "intellij"],
    promptAliases: ["intellij idea", "intellij"],
    cliCandidates: ["idea"],
    supportsWorkspaceOpen: true,
    rank: 90,
  },
  {
    id: "webstorm",
    displayName: "WebStorm",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["webstorm"],
    promptAliases: ["webstorm"],
    cliCandidates: [],
    supportsWorkspaceOpen: true,
    rank: 95,
  },
  {
    id: "pycharm",
    displayName: "PyCharm",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["pycharm"],
    promptAliases: ["pycharm"],
    cliCandidates: [],
    supportsWorkspaceOpen: true,
    rank: 100,
  },
  {
    id: "goland",
    displayName: "GoLand",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["goland"],
    promptAliases: ["goland"],
    cliCandidates: [],
    supportsWorkspaceOpen: true,
    rank: 105,
  },
  {
    id: "clion",
    displayName: "CLion",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["clion"],
    promptAliases: ["clion"],
    cliCandidates: [],
    supportsWorkspaceOpen: true,
    rank: 110,
  },
  {
    id: "rider",
    displayName: "Rider",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["rider"],
    promptAliases: ["rider"],
    cliCandidates: [],
    supportsWorkspaceOpen: true,
    rank: 115,
  },
  {
    id: "datagrip",
    displayName: "DataGrip",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["datagrip"],
    promptAliases: ["datagrip"],
    cliCandidates: [],
    supportsWorkspaceOpen: true,
    rank: 120,
  },
  {
    id: "phpstorm",
    displayName: "PhpStorm",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["phpstorm"],
    promptAliases: ["phpstorm"],
    cliCandidates: [],
    supportsWorkspaceOpen: true,
    rank: 125,
  },
  {
    id: "rubymine",
    displayName: "RubyMine",
    family: "jetbrains",
    aiMode: "AI plugins",
    matchers: ["rubymine"],
    promptAliases: ["rubymine"],
    cliCandidates: [],
    supportsWorkspaceOpen: true,
    rank: 130,
  },
];

const AGENT_RUNTIME_CATALOG = [
  {
    id: "codex",
    displayName: "Codex CLI",
    provider: "OpenAI",
    commandCandidates: ["codex"],
    supportsTaskExecution: true,
    supportsSessionResume: true,
    sessionKind: "thread",
  },
  {
    id: "claude-code",
    displayName: "Claude Code",
    provider: "Anthropic",
    commandCandidates: ["claude"],
    supportsTaskExecution: true,
    supportsSessionResume: true,
    sessionKind: "session",
  },
  {
    id: "gemini-cli",
    displayName: "Gemini CLI",
    provider: "Google",
    commandCandidates: ["gemini"],
    supportsTaskExecution: true,
    supportsSessionResume: true,
    sessionKind: "session",
  },
  {
    id: "aider",
    displayName: "Aider",
    provider: "Aider",
    commandCandidates: ["aider"],
    supportsTaskExecution: true,
    supportsSessionResume: true,
    sessionKind: "session",
  },
  {
    id: "goose",
    displayName: "Goose",
    provider: "Block",
    commandCandidates: ["goose"],
    supportsTaskExecution: true,
    supportsSessionResume: true,
    sessionKind: "session",
  },
  {
    id: "opencode",
    displayName: "OpenCode",
    provider: "OpenCode",
    commandCandidates: ["opencode"],
    supportsTaskExecution: true,
    supportsSessionResume: true,
    sessionKind: "session",
  },
];

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function findAvailableCommand(candidates = []) {
  const lookup = process.platform === "win32" ? "where" : "which";
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    if (path.isAbsolute(candidate) && fs.existsSync(candidate)) {
      return candidate;
    }
    const result = spawnSync(lookup, [candidate], { stdio: "ignore" });
    if (result.status === 0) {
      return candidate;
    }
  }
  return "";
}

function findAgentRuntimeCatalogEntry(runtimeId) {
  const normalizedId = normalizeText(runtimeId);
  if (!normalizedId) {
    return null;
  }

  return (
    AGENT_RUNTIME_CATALOG.find(
      (entry) => normalizeText(entry.id) === normalizedId,
    ) || null
  );
}

function findApplicationCatalogEntry(applicationName) {
  const normalizedName = normalizeText(applicationName);
  if (!normalizedName) {
    return null;
  }

  return (
    AI_APPLICATION_CATALOG.find((entry) =>
      entry.matchers.some((matcher) => normalizedName.includes(normalizeText(matcher))),
    ) || null
  );
}

function uniqueStrings(values = []) {
  return [...new Set(values.filter(Boolean).map((value) => String(value).trim()).filter(Boolean))];
}

function enrichInstalledApplications(applications = []) {
  return applications
    .map((application) => {
      const entry =
        findApplicationCatalogEntry(application.name) ||
        findApplicationCatalogEntry(path.basename(application.path || "", ".app"));
      const cliCommand = entry ? findAvailableCommand(entry.cliCandidates) : "";

      return {
        ...application,
        integrationId: entry?.id || "",
        integrationDisplayName: entry?.displayName || "",
        aiFamily: entry?.family || "",
        aiMode: entry?.aiMode || "",
        promptAliases: entry
          ? uniqueStrings([entry.displayName, ...(entry.promptAliases || [])])
          : [],
        cliCommand,
        supportsWorkspaceOpen: entry?.supportsWorkspaceOpen === true,
        compatibilityRank: Number(entry?.rank || 999),
      };
    })
    .sort((a, b) => {
      const rankDelta = Number(a.compatibilityRank || 999) - Number(b.compatibilityRank || 999);
      if (rankDelta !== 0) {
        return rankDelta;
      }
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
}

function listCompatibleAiApplications(applications = []) {
  return enrichInstalledApplications(applications).filter((application) => application.integrationId);
}

function detectAgentRuntimes(options = {}) {
  const commandOverrides = options.commandOverrides || {};
  return AGENT_RUNTIME_CATALOG.map((runtime) => {
    const command = findAvailableCommand([
      commandOverrides[runtime.id],
      ...(runtime.commandCandidates || []),
    ]);
    if (!command) {
      return null;
    }

    return {
      id: runtime.id,
      name: runtime.displayName,
      provider: runtime.provider,
      command,
      supportsTaskExecution: runtime.supportsTaskExecution === true,
      supportsThreadResume: runtime.supportsSessionResume === true,
      supportsSessionResume: runtime.supportsSessionResume === true,
      sessionKind: runtime.sessionKind || "session",
    };
  }).filter(Boolean);
}

function resolveAgentRuntime(runtimeId, options = {}) {
  const entry = findAgentRuntimeCatalogEntry(runtimeId);
  if (!entry) {
    return null;
  }

  const commandOverrides = options.commandOverrides || {};
  const command = findAvailableCommand([
    commandOverrides[entry.id],
    ...(entry.commandCandidates || []),
  ]);

  return {
    id: entry.id,
    name: entry.displayName,
    provider: entry.provider,
    command,
    supportsTaskExecution: entry.supportsTaskExecution === true,
    supportsThreadResume: entry.supportsSessionResume === true,
    supportsSessionResume: entry.supportsSessionResume === true,
    sessionKind: entry.sessionKind || "session",
  };
}

function resolveApplicationTarget(target, installedApplications = []) {
  const normalizedApplications = enrichInstalledApplications(installedApplications);
  const requestedPath = String(target?.appPath || target?.path || "").trim();
  const requestedId = normalizeText(target?.applicationId || target?.integrationId || "");
  const requestedName = normalizeText(target?.appName || target?.name || "");

  if (requestedPath) {
    const pathMatch = normalizedApplications.find(
      (application) => String(application.path || "").toLowerCase() === requestedPath.toLowerCase(),
    );
    if (pathMatch) {
      return pathMatch;
    }
  }

  if (requestedId) {
    const idMatch = normalizedApplications.find(
      (application) =>
        normalizeText(application.integrationId) === requestedId ||
        normalizeText(application.id) === requestedId,
    );
    if (idMatch) {
      return idMatch;
    }
  }

  if (!requestedName) {
    return null;
  }

  return (
    normalizedApplications.find((application) =>
      (application.promptAliases || []).some(
        (alias) =>
          requestedName === normalizeText(alias) || requestedName.includes(normalizeText(alias)),
      ),
    ) ||
    normalizedApplications.find(
      (application) => normalizeText(application.name) === requestedName,
    ) ||
    normalizedApplications.find((application) =>
      normalizeText(application.name).includes(requestedName),
    ) ||
    null
  );
}

module.exports = {
  AGENT_RUNTIME_CATALOG,
  AI_APPLICATION_CATALOG,
  detectAgentRuntimes,
  enrichInstalledApplications,
  findAgentRuntimeCatalogEntry,
  listCompatibleAiApplications,
  resolveAgentRuntime,
  resolveApplicationTarget,
};
