const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopApi", {
  getLocalState: () => ipcRenderer.invoke("desktop:getLocalState"),
  chooseWorkspace: () => ipcRenderer.invoke("desktop:chooseWorkspace"),
  removeWorkspace: (workspaceId) => ipcRenderer.invoke("desktop:removeWorkspace", workspaceId),
  updateSettings: (patch) => ipcRenderer.invoke("desktop:updateSettings", patch),
  resetDesktopIdentity: () => ipcRenderer.invoke("desktop:resetDesktopIdentity"),
  generateQr: (value) => ipcRenderer.invoke("desktop:generateQr", value),
  evaluateTask: (task) => ipcRenderer.invoke("desktop:evaluateTask", task),
  startTask: (task) => ipcRenderer.invoke("desktop:startTask", task),
  cancelTask: (taskId) => ipcRenderer.invoke("desktop:cancelTask", taskId),
  resetAuthStorage: () => ipcRenderer.invoke("desktop:resetAuthStorage"),
  openExternal: (url) => ipcRenderer.invoke("desktop:openExternal", url),
  revealPath: (targetPath) => ipcRenderer.invoke("desktop:revealPath", targetPath),
  focusWindow: () => ipcRenderer.invoke("desktop:focusWindow"),
  createVisibleCodexThread: () => ipcRenderer.invoke("desktop:createVisibleCodexThread"),
  getCodexThreadsSnapshot: (options) => ipcRenderer.invoke("desktop:getCodexThreadsSnapshot", options),
  getCodexMirrorSnapshot: (options) => ipcRenderer.invoke("desktop:getCodexMirrorSnapshot", options),
  getDesktopStreamState: () => ipcRenderer.invoke("desktop:getDesktopStreamState"),
  startDesktopStream: (options) => ipcRenderer.invoke("desktop:startDesktopStream", options),
  refreshDesktopStream: () => ipcRenderer.invoke("desktop:refreshDesktopStream"),
  stopDesktopStream: () => ipcRenderer.invoke("desktop:stopDesktopStream"),
  listInstalledApplications: () => ipcRenderer.invoke("desktop:listInstalledApplications"),
  launchApplication: (target) => ipcRenderer.invoke("desktop:launchApplication", target),
  listDevServerSockets: () => ipcRenderer.invoke("desktop:listDevServerSockets"),
  openDevServerSocket: (options) => ipcRenderer.invoke("desktop:openDevServerSocket", options),
  closeDevServerSocket: (socketId) => ipcRenderer.invoke("desktop:closeDevServerSocket", socketId),
  listEmulatorTargets: () => ipcRenderer.invoke("desktop:listEmulatorTargets"),
  listActiveEmulatorSessions: () => ipcRenderer.invoke("desktop:listActiveEmulatorSessions"),
  startEmulatorSession: (options) => ipcRenderer.invoke("desktop:startEmulatorSession", options),
  stopEmulatorSession: (sessionId) => ipcRenderer.invoke("desktop:stopEmulatorSession", sessionId),
  sendEmulatorControl: (options) => ipcRenderer.invoke("desktop:sendEmulatorControl", options),
  listActiveTerminalSessions: () => ipcRenderer.invoke("desktop:listActiveTerminalSessions"),
  startTerminalSession: (options) => ipcRenderer.invoke("desktop:startTerminalSession", options),
  sendTerminalInput: (options) => ipcRenderer.invoke("desktop:sendTerminalInput", options),
  stopTerminalSession: (terminalId, reason) =>
    ipcRenderer.invoke("desktop:stopTerminalSession", terminalId, reason),
  onTaskEvent: (callback) => {
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on("task-event", wrapped);
    return () => ipcRenderer.removeListener("task-event", wrapped);
  },
  onDevSocketEvent: (callback) => {
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on("dev-socket-event", wrapped);
    return () => ipcRenderer.removeListener("dev-socket-event", wrapped);
  },
  onEmulatorEvent: (callback) => {
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on("emulator-event", wrapped);
    return () => ipcRenderer.removeListener("emulator-event", wrapped);
  },
  onDesktopStreamEvent: (callback) => {
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on("desktop-stream-event", wrapped);
    return () => ipcRenderer.removeListener("desktop-stream-event", wrapped);
  },
  onTerminalEvent: (callback) => {
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on("terminal-event", wrapped);
    return () => ipcRenderer.removeListener("terminal-event", wrapped);
  },
  onCodexMirrorEvent: (callback) => {
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on("codex-mirror-event", wrapped);
    return () => ipcRenderer.removeListener("codex-mirror-event", wrapped);
  },
});
