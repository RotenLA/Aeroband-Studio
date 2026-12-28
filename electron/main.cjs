const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");

function createWindow() {
  const win = new BrowserWindow({
    width: 1500,
    height: 1000,
    backgroundColor: "#0b0b0f",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs"),
      enableBlinkFeatures: "Serial",
    },
  });

  win.webContents.setZoomFactor(1);
  win.webContents.setVisualZoomLevelLimits(1, 1);
  win.webContents.on("did-finish-load", () => win.webContents.setZoomFactor(1));
  win.webContents.on("before-input-event", (event, input) => {
    if ((input.control || input.meta) && ["+", "=", "-", "_", "0"].includes(input.key)) event.preventDefault();
  });

  let pendingSelect = null;

  // Forward the port list to the renderer and wait for the user's pick.
  win.webContents.session.on("select-serial-port", (event, portList, _webContents, callback) => {
    event.preventDefault();

    if (!portList || portList.length === 0) {
      callback("");
      return;
    }

    // If only one port, just pick it (no point in showing a picker).
    if (portList.length === 1) {
      callback(portList[0].portId);
      return;
    }

    pendingSelect = callback;
    win.webContents.send("serial-ports", portList);
  });

  ipcMain.on("serial-port-selected", (_e, portId) => {
    if (pendingSelect) {
      const cb = pendingSelect;
      pendingSelect = null;
      cb(portId || "");
    }
  });

  win.webContents.session.setPermissionCheckHandler((_wc, permission) => {
    if (permission === "serial") return true;
    return true;
  });

  win.webContents.session.setDevicePermissionHandler((details) => {
    if (details.deviceType === "serial") return true;
    return false;
  });

  win.loadFile(path.join(__dirname, "..", "dist-electron", "index.html"));
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
