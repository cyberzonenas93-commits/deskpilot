import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryJsPath = path.join(packageRoot, "src/index.js");
const entryTypesPath = path.join(packageRoot, "src/index.d.ts");

assert.ok(fs.existsSync(entryJsPath), "Missing src/index.js");
assert.ok(fs.existsSync(entryTypesPath), "Missing src/index.d.ts");

const ui = await import(pathToFileURL(entryJsPath).href);

const html = ui.renderPageShell({
  eyebrow: "DeskPilot",
  title: "Prompt help",
  intro: "Keep the next step simple and visible.",
  sections: [
    ui.renderNoticeBanner({
      title: "Full control is visible",
      message: "Owners can always see when full access is on."
    }),
    ui.renderPromptCard({
      title: "Ask for help",
      prompt: "Describe what the other device needs.",
      primaryAction: "Send prompt"
    })
  ]
});

assert.match(html, /Prompt help/);
assert.match(html, /Full control is visible/);
assert.match(html, /Send prompt/);

console.log("ui build check passed.");
