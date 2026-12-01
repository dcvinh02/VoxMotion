/** Names of IPC channels shared by the main process and the preload bridge. */
export const IPC = {
  pronunciationExport: 'speech:pronunciationExport',
  vieneuStatus: 'speech:vieneuStatus',
  vieneuInstall: 'speech:vieneuInstall',
  vieneuCancel: 'speech:vieneuCancel',
  vieneuUninstall: 'speech:vieneuUninstall',
  /** main → renderer */
  vieneuProgress: 'speech:vieneuProgress',
  scriptProjects: 'script:projects',
  scriptDelete: 'script:delete',
  openStudio: 'studio:open',
  voiceProgress: 'script:voiceProgress',
  scriptEdit: 'script:edit',
  artwork: 'artwork:edit',
  scriptQuote: 'script:quote',
  scriptRun: 'script:run',
  scriptCancel: 'script:cancel',
  aiState: 'ai:state',
  aiSave: 'ai:save',
  aiRoute: 'ai:route',
  aiBudget: 'ai:budget',
  aiList: 'ai:list',
  aiCheck: 'ai:check',
  importRun: 'import:run',
  importDrop: 'import:drop',
  importCancel: 'import:cancel',
  importProgress: 'import:progress',
  importList: 'import:list',
  importPreview: 'import:preview',
  libraryOverview: 'library:overview',
  libraryChange: 'library:change',
  libraryProjects: 'library:projects',
  libraryCategories: 'library:categories',
  librarySearch: 'library:search',
  libraryEditCategory: 'library:editcategory',
  libraryIndex: 'library:index',
  libraryThumbnail: 'library:thumbnail',
  libraryPreview: 'library:preview',
  libraryReview: 'library:review',
  libraryModel: 'library:model',
  libraryDownloadModel: 'library:downloadmodel',
  librarySummary: 'library:summary',
  libraryCandidates: 'library:candidates',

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
  typographyList: 'typography:list',
  typographyImport: 'typography:import',
  typographyFont: 'typography:font',
  typographySave: 'typography:save',
  pickFlowImages: 'script:pick-images',
  renderScript: 'render:script',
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
