import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { getLiveBrowserRoute, liveBrowserRoutes, renderBrowserAppDocument } from "../src/browser-runtime.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetsRoot = path.join(packageRoot, "assets");
const distRoot = path.join(packageRoot, "dist");

export async function exportStaticSite() {
  fs.rmSync(distRoot, {
    recursive: true,
    force: true
  });
  fs.mkdirSync(distRoot, {
    recursive: true
  });

  const routes = [...liveBrowserRoutes, "/404/"];

  for (const routePath of routes) {
    const normalizedRoute = routePath === "/404/" ? "/history/" : routePath;
    const route = getLiveBrowserRoute(normalizedRoute);
    const html = renderBrowserAppDocument({
      routeTitle: routePath === "/404/" ? "DeskPilot" : `${route.title} | DeskPilot`,
      routeDescription: routePath === "/404/"
        ? "DeskPilot live browser workspace"
        : `${route.title} in the DeskPilot live browser workspace`
    });
    const outputPath = routeToOutputPath(routePath);

    fs.mkdirSync(path.dirname(outputPath), {
      recursive: true
    });
    fs.writeFileSync(outputPath, html);
  }

  copyStaticAssets({
    sourceRoot: assetsRoot,
    outputRoot: distRoot
  });
}

function routeToOutputPath(routePath) {
  if (routePath === "/") {
    return path.join(distRoot, "index.html");
  }

  if (routePath === "/404/") {
    return path.join(distRoot, "404.html");
  }

  const trimmed = routePath.replace(/^\/+|\/+$/g, "");
  return path.join(distRoot, trimmed, "index.html");
}

function copyStaticAssets({
  sourceRoot,
  outputRoot
}) {
  if (!fs.existsSync(sourceRoot)) {
    return;
  }

  for (const entry of fs.readdirSync(sourceRoot, {
    withFileTypes: true
  })) {
    const sourcePath = path.join(sourceRoot, entry.name);
    const outputPath = path.join(outputRoot, entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(outputPath, {
        recursive: true
      });
      copyStaticAssets({
        sourceRoot: sourcePath,
        outputRoot: outputPath
      });
      continue;
    }

    fs.mkdirSync(path.dirname(outputPath), {
      recursive: true
    });
    fs.copyFileSync(sourcePath, outputPath);
  }
}
