const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("taxcliApproval", {
  get: () => ipcRenderer.invoke("computer-approval:get"),
  decide: (choice) => ipcRenderer.invoke("computer-approval:decide", ["allow", "deny", "stop"].includes(choice) ? choice : "deny")
});
