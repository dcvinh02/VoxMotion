import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import { IPC } from '@core/ipc';
import type { VoxMotionApi } from './api';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: VoxMotionApi = {
  pronunciationExport: (entries) => ipcRenderer.invoke(IPC.pronunciationExport, entries),
  vieneuStatus: () => ipcRenderer.invoke(IPC.vieneuStatus),
  vieneuInstall: () => ipcRenderer.invoke(IPC.vieneuInstall),
  vieneuCancel: () => ipcRenderer.invoke(IPC.vieneuCancel),
  vieneuUninstall: () => ipcRenderer.invoke(IPC.vieneuUninstall),
  onVieNeuProgress: (listener) => subscribe(IPC.vieneuProgress, listener),
  scriptProjects: () => ipcRenderer.invoke(IPC.scriptProjects),
  scriptDelete: (file) => ipcRenderer.invoke(IPC.scriptDelete, file),
  openStudio: (file) => ipcRenderer.invoke(IPC.openStudio, file),
  onVoiceProgress: (listener) => subscribe(IPC.voiceProgress, listener),
  scriptEdit: (file, command) => ipcRenderer.invoke(IPC.scriptEdit, file, command),
  artwork: (command) => ipcRenderer.invoke(IPC.artwork, command),
  scriptQuote: (input) => ipcRenderer.invoke(IPC.scriptQuote, input),
  scriptRun: (input, approvedUsd) => ipcRenderer.invoke(IPC.scriptRun, input, approvedUsd),
  scriptCancel: () => ipcRenderer.invoke(IPC.scriptCancel),
  aiState: () => ipcRenderer.invoke(IPC.aiState),
  aiSave: (input) => ipcRenderer.invoke(IPC.aiSave, input),
  aiRoute: (routes) => ipcRenderer.invoke(IPC.aiRoute, routes),
  aiBudget: (budget) => ipcRenderer.invoke(IPC.aiBudget, budget),
  aiList: (id, kind, refresh) => ipcRenderer.invoke(IPC.aiList, id, kind, refresh),
  aiCheck: (input, save) => ipcRenderer.invoke(IPC.aiCheck, input, save),
  importRun: (id, request, options) => ipcRenderer.invoke(IPC.importRun, id, request, options),
  importDrop: (id, files, options) =>
    ipcRenderer.invoke(
      IPC.importDrop,
      id,
      files.map((file) => webUtils.getPathForFile(file)).filter(Boolean),
      options,
    ),
  importCancel: (id) => ipcRenderer.invoke(IPC.importCancel, id),
  onImportProgress: (callback) => subscribe(IPC.importProgress, callback),
  importList: () => ipcRenderer.invoke(IPC.importList),
  importPreview: (id, audio) => ipcRenderer.invoke(IPC.importPreview, id, audio),
  libraryOverview: () => ipcRenderer.invoke(IPC.libraryOverview),
  libraryChange: (change) => ipcRenderer.invoke(IPC.libraryChange, change),
  libraryProjects: (id) => ipcRenderer.invoke(IPC.libraryProjects, id),
  libraryCategories: () => ipcRenderer.invoke(IPC.libraryCategories),
  librarySearch: (query) => ipcRenderer.invoke(IPC.librarySearch, query),
  libraryEditCategory: (input) => ipcRenderer.invoke(IPC.libraryEditCategory, input),
  libraryIndex: () => ipcRenderer.invoke(IPC.libraryIndex),
  libraryThumbnail: (id) => ipcRenderer.invoke(IPC.libraryThumbnail, id),
  libraryPreview: (id) => ipcRenderer.invoke(IPC.libraryPreview, id),
  libraryReview: (id, review) => ipcRenderer.invoke(IPC.libraryReview, id, review),
  libraryModel: () => ipcRenderer.invoke(IPC.libraryModel),
  libraryDownloadModel: () => ipcRenderer.invoke(IPC.libraryDownloadModel),
  librarySummary: (limit) => ipcRenderer.invoke(IPC.librarySummary, limit),
  libraryCandidates: (query) => ipcRenderer.invoke(IPC.libraryCandidates, query),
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
  typographyList: () => ipcRenderer.invoke(IPC.typographyList),
  typographyImport: (folder, title) => ipcRenderer.invoke(IPC.typographyImport, folder, title),
  typographyFont: (id) => ipcRenderer.invoke(IPC.typographyFont, id),
  typographySave: (id, style) => ipcRenderer.invoke(IPC.typographySave, id, style),
  pickFlowImages: () => ipcRenderer.invoke(IPC.pickFlowImages),
  renderScript: (file) => ipcRenderer.invoke(IPC.renderScript, file),
  renderDemo: (format) => ipcRenderer.invoke(IPC.renderDemo, format),
  cancelRender: () => ipcRenderer.invoke(IPC.cancelRender),
  onRenderProgress: (listener) => subscribe(IPC.renderProgress, listener),
  brandGet: () => ipcRenderer.invoke(IPC.brandGet),
  brandUpdate: (patch) => ipcRenderer.invoke(IPC.brandUpdate, patch),
  brandUploadLogo: (title) => ipcRenderer.invoke(IPC.brandUploadLogo, title),
  brandClearLogo: () => ipcRenderer.invoke(IPC.brandClearLogo),
  brandUploadIntro: (title) => ipcRenderer.invoke(IPC.brandUploadIntro, title),
  brandClearIntro: () => ipcRenderer.invoke(IPC.brandClearIntro),
  postsLoad: (projectFile) => ipcRenderer.invoke(IPC.postsLoad, projectFile),
  postsQuote: (request) => ipcRenderer.invoke(IPC.postsQuote, request),
  postsGenerate: (request, approvedUsd) =>
    ipcRenderer.invoke(IPC.postsGenerate, request, approvedUsd),
  postsSave: (projectFile, data) => ipcRenderer.invoke(IPC.postsSave, projectFile, data),
};

contextBridge.exposeInMainWorld('voxmotion', api);
