import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC } from '@core/ipc';
import type { VoxMotionApi } from './api';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: VoxMotionApi = {
  getBootstrap: () => ipcRenderer.invoke(IPC.getBootstrap),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),
  copyText: (text) => ipcRenderer.invoke(IPC.copyText, text),
  openDataFolder: () => ipcRenderer.invoke(IPC.openDataFolder),
  showItemInFolder: (path) => ipcRenderer.invoke(IPC.showItemInFolder, path),

  dataInfo: () => ipcRenderer.invoke(IPC.dataInfo),
  chooseDataFolder: (labels) => ipcRenderer.invoke(IPC.chooseDataFolder, labels),
  moveDataFolder: (target) => ipcRenderer.invoke(IPC.moveDataFolder, target),
  cancelDataMove: () => ipcRenderer.invoke(IPC.cancelDataMove),
  onDataMoveProgress: (listener) => subscribe(IPC.dataMoveProgress, listener),

  log: (event) => ipcRenderer.send(IPC.logWrite, event),
  queryLogs: (query) => ipcRenderer.invoke(IPC.logQuery, query),
  logProjects: () => ipcRenderer.invoke(IPC.logProjects),
  exportLogs: (query, format, labels) => ipcRenderer.invoke(IPC.logExport, query, format, labels),
  clearLogs: (before) => ipcRenderer.invoke(IPC.logClear, before),
  onLogsChanged: (listener) => subscribe(IPC.logChanged, () => listener()),
  renderDemo: (format) => ipcRenderer.invoke(IPC.renderDemo, format),
  cancelRender: () => ipcRenderer.invoke(IPC.cancelRender),
  onRenderProgress: (listener) => subscribe(IPC.renderProgress, listener),
};

contextBridge.exposeInMainWorld('voxmotion', api);
