/** Names of IPC channels shared by the main process and the preload bridge. */
export const IPC = {
  getBootstrap: 'app:get-bootstrap',
  updateSettings: 'settings:update',
  copyText: 'clipboard:write-text',
  openDataFolder: 'app:open-data-folder',
  showItemInFolder: 'app:show-item-in-folder',
  dataInfo: 'data:info',
  chooseDataFolder: 'data:choose-folder',
  moveDataFolder: 'data:move',
  cancelDataMove: 'data:cancel-move',
  /** main → renderer */
  dataMoveProgress: 'data:move-progress',
  logWrite: 'log:write',
  logQuery: 'log:query',
  logProjects: 'log:projects',
  logExport: 'log:export',
  logClear: 'log:clear',
  /** main → renderer: new events were written */
  logChanged: 'log:changed',
  renderDemo: 'render:demo',
  cancelRender: 'render:cancel',
  /** main → renderer */
  renderProgress: 'render:progress',
} as const;

/** Labels the renderer passes for native dialogs (the main process has no translations). */
export interface DialogLabels {
  title: string;
  buttonLabel?: string;
  defaultName?: string;
  /** Names for the file type filters, e.g. { jsonl: 'Log (JSON Lines)', txt: 'Text' }. */
  filters?: Record<string, string>;
}
