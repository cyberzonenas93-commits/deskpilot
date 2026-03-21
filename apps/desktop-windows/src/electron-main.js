import path from "node:path";
import { fileURLToPath } from "node:url";

import { app, BrowserWindow, Menu, Tray } from "electron";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iconPath = path.resolve(packageRoot, "../web/assets/brand/desktop_256.png");
let mainWindow = null;
let tray = null;
let quitting = false;

app.whenReady().then(() => {
  mainWindow = createMainWindow();
  tray = createTray();
});

app.on("activate", () => {
  if (mainWindow) {
    mainWindow.show();
    return;
  }

  mainWindow = createMainWindow();
});

app.on("before-quit", () => {
  quitting = true;
});

function createMainWindow() {
  const window = new BrowserWindow({
    width: 448,
    height: 768,
    minWidth: 404,
    minHeight: 720,
    title: "DeskPilot for Windows",
    backgroundColor: "#0b1220",
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(packageRoot, "src/preload.cjs")
    }
  });

  window.loadFile(path.join(packageRoot, "dist/app.html"));
  window.on("close", (event) => {
    if (quitting) {
      return;
    }

    event.preventDefault();
    window.hide();
  });

  return window;
}

function createTray() {
  const nextTray = new Tray(iconPath);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show DeskPilot",
      click() {
        mainWindow?.show();
      }
    },
    {
      label: "DeskPilot keeps running in the background",
      enabled: false
    },
    {
      type: "separator"
    },
    {
      label: "Quit DeskPilot",
      click() {
        quitting = true;
        app.quit();
      }
    }
  ]);

  nextTray.setToolTip("DeskPilot for Windows");
  nextTray.setContextMenu(contextMenu);
  nextTray.on("click", () => {
    mainWindow?.show();
  });

  return nextTray;
}
