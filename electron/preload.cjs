const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronSerial", {
  onPorts: (cb) => {
    const listener = (_e, ports) => cb(ports);
    ipcRenderer.on("serial-ports", listener);
    return () => ipcRenderer.removeListener("serial-ports", listener);
  },
  select: (portId) => ipcRenderer.send("serial-port-selected", portId),
});
