"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jaitraRemote", {
  setHost: (host) => ipcRenderer.invoke("set-host", host),
  getHost: () => ipcRenderer.invoke("get-host"),
});
