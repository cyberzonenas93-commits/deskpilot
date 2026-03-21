import fs from "node:fs";
import path from "node:path";

import {
  renderTurnConfig,
  resolveTurnRuntimeConfig
} from "./turn-runtime.mjs";

const args = new Set(process.argv.slice(2));
const outputIndex = process.argv.indexOf("--output");
const outputPath = outputIndex >= 0 ? process.argv[outputIndex + 1] : null;
const renderToStdout = args.has("--stdout") || !outputPath;

const rendered = renderTurnConfig(resolveTurnRuntimeConfig(process.env));

if (!renderToStdout && outputPath) {
  fs.writeFileSync(path.resolve(process.cwd(), outputPath), rendered);
  console.log(`DeskPilot wrote TURN config to ${path.resolve(process.cwd(), outputPath)}`);
  process.exit(0);
}

process.stdout.write(rendered);
