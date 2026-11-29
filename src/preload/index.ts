import { contextBridge, ipcRenderer } from 'electron'
import type { AiStreamEvent } from '@shared/ai'
import { IPC, type ImaginaApi } from '@shared/ipc'

// Surface minimale et typée exposée à l'interface (aucun accès Node direct).
const api: ImaginaApi = {
  setThemeSource: (source) => ipcRenderer.invoke(IPC.setThemeSource, source),
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo),
  showLicenses: () => ipcRenderer.invoke(IPC.showLicenses),
  setFullScreen: (fullScreen) => ipcRenderer.invoke(IPC.setFullScreen, fullScreen),
  onFullScreenChange: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, fullScreen: unknown): void => {
      handler(fullScreen === true)
    }
    ipcRenderer.on(IPC.fullScreenChanged, listener)
    return () => {
      ipcRenderer.removeListener(IPC.fullScreenChanged, listener)
    }
  },

  projects: {
    create: (input) => ipcRenderer.invoke(IPC.projectCreate, input),
    open: (path) => ipcRenderer.invoke(IPC.projectOpen, path),
    close: () => ipcRenderer.invoke(IPC.projectClose),
    current: () => ipcRenderer.invoke(IPC.projectCurrent),
    listRecent: () => ipcRenderer.invoke(IPC.projectListRecent),
    forgetRecent: (path) => ipcRenderer.invoke(IPC.projectForgetRecent, path),
    setWordGoal: (goal) => ipcRenderer.invoke(IPC.projectSetWordGoal, goal),
    setDailyGoal: (goal) => ipcRenderer.invoke(IPC.projectSetDailyGoal, goal),
    restoreArchive: () => ipcRenderer.invoke(IPC.projectRestoreArchive)
  },

  nodes: {
    create: (input) => ipcRenderer.invoke(IPC.nodeCreate, input),
    get: (id) => ipcRenderer.invoke(IPC.nodeGet, id),
    saveContent: (input) => ipcRenderer.invoke(IPC.nodeSaveContent, input),
    rename: (id, title) => ipcRenderer.invoke(IPC.nodeRename, id, title),
    setWordGoal: (id, goal) => ipcRenderer.invoke(IPC.nodeSetWordGoal, id, goal),
    getNotes: (id) => ipcRenderer.invoke(IPC.nodeGetNotes, id),
    updateMeta: (id, patch) => ipcRenderer.invoke(IPC.nodeUpdateMeta, id, patch),
    setTags: (id, tagIds) => ipcRenderer.invoke(IPC.nodeSetTags, id, tagIds),
    move: (input) => ipcRenderer.invoke(IPC.nodeMove, input),
    duplicate: (id, title) => ipcRenderer.invoke(IPC.nodeDuplicate, id, title),
    trash: (id) => ipcRenderer.invoke(IPC.nodeTrash, id),
    restore: (id) => ipcRenderer.invoke(IPC.nodeRestore, id),
    purge: (id) => ipcRenderer.invoke(IPC.nodePurge, id),
    emptyTrash: () => ipcRenderer.invoke(IPC.nodeEmptyTrash),
    merge: (id) => ipcRenderer.invoke(IPC.nodeMerge, id),
    split: (input) => ipcRenderer.invoke(IPC.nodeSplit, input),
    manuscript: () => ipcRenderer.invoke(IPC.nodeManuscript)
  },

  statuses: {
    create: (input) => ipcRenderer.invoke(IPC.statusCreate, input),
    update: (id, patch) => ipcRenderer.invoke(IPC.statusUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(IPC.statusDelete, id),
    reorder: (ids) => ipcRenderer.invoke(IPC.statusReorder, ids)
  },

  tags: {
    create: (input) => ipcRenderer.invoke(IPC.tagCreate, input),
    update: (id, patch) => ipcRenderer.invoke(IPC.tagUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(IPC.tagDelete, id)
  },

  snapshots: {
    create: (nodeId, label) => ipcRenderer.invoke(IPC.snapshotCreate, nodeId, label),
    list: (nodeId) => ipcRenderer.invoke(IPC.snapshotList, nodeId),
    get: (id) => ipcRenderer.invoke(IPC.snapshotGet, id),
    restore: (id) => ipcRenderer.invoke(IPC.snapshotRestore, id),
    remove: (id) => ipcRenderer.invoke(IPC.snapshotDelete, id)
  },

  backups: {
    create: () => ipcRenderer.invoke(IPC.backupCreate),
    list: () => ipcRenderer.invoke(IPC.backupList),
    openFolder: () => ipcRenderer.invoke(IPC.backupOpenFolder)
  },

  checkIntegrity: () => ipcRenderer.invoke(IPC.projectCheckIntegrity),

  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    setBackup: (patch) => ipcRenderer.invoke(IPC.settingsSetBackup, patch)
  },

  grammar: {
    state: () => ipcRenderer.invoke(IPC.grammarState),
    check: (items) => ipcRenderer.invoke(IPC.grammarCheck, items),
    suggest: (word) => ipcRenderer.invoke(IPC.grammarSuggest, word),
    setEnabled: (enabled) => ipcRenderer.invoke(IPC.grammarSetEnabled, enabled),
    addWord: (word) => ipcRenderer.invoke(IPC.grammarAddWord, word),
    removeWord: (id) => ipcRenderer.invoke(IPC.grammarRemoveWord, id),
    ignoreRule: (ruleId) => ipcRenderer.invoke(IPC.grammarIgnoreRule, ruleId),
    reactivateRule: (ruleId) => ipcRenderer.invoke(IPC.grammarReactivateRule, ruleId),
    setOptions: (options) => ipcRenderer.invoke(IPC.grammarSetOptions, options)
  },

  world: {
    load: () => ipcRenderer.invoke(IPC.worldLoad),
    get: (id) => ipcRenderer.invoke(IPC.worldGet, id),
    createCategory: (input) => ipcRenderer.invoke(IPC.worldCategoryCreate, input),
    updateCategory: (id, patch) => ipcRenderer.invoke(IPC.worldCategoryUpdate, id, patch),
    removeCategory: (id) => ipcRenderer.invoke(IPC.worldCategoryDelete, id),
    createEntity: (input) => ipcRenderer.invoke(IPC.worldEntityCreate, input),
    updateEntity: (id, patch) => ipcRenderer.invoke(IPC.worldEntityUpdate, id, patch),
    trashEntity: (id) => ipcRenderer.invoke(IPC.worldEntityTrash, id),
    restoreEntity: (id) => ipcRenderer.invoke(IPC.worldEntityRestore, id),
    purgeEntity: (id) => ipcRenderer.invoke(IPC.worldEntityPurge, id),
    emptyTrash: () => ipcRenderer.invoke(IPC.worldEmptyTrash),
    addRelation: (input) => ipcRenderer.invoke(IPC.worldRelationAdd, input),
    updateRelation: (id, label) => ipcRenderer.invoke(IPC.worldRelationUpdate, id, label),
    removeRelation: (id) => ipcRenderer.invoke(IPC.worldRelationRemove, id),
    occurrences: (entityId) => ipcRenderer.invoke(IPC.worldOccurrences, entityId),
    sceneEntities: (nodeId) => ipcRenderer.invoke(IPC.worldSceneEntities, nodeId),
    setPresence: (input) => ipcRenderer.invoke(IPC.worldSetPresence, input),
    chooseImage: (id) => ipcRenderer.invoke(IPC.worldChooseImage, id),
    clearImage: (id) => ipcRenderer.invoke(IPC.worldClearImage, id),
    image: (id) => ipcRenderer.invoke(IPC.worldImage, id)
  },

  research: {
    load: () => ipcRenderer.invoke(IPC.researchLoad),
    get: (id) => ipcRenderer.invoke(IPC.researchGet, id),
    createFolder: (name) => ipcRenderer.invoke(IPC.researchFolderCreate, name),
    renameFolder: (id, name) => ipcRenderer.invoke(IPC.researchFolderRename, id, name),
    deleteFolder: (id) => ipcRenderer.invoke(IPC.researchFolderDelete, id),
    create: (input) => ipcRenderer.invoke(IPC.researchCreate, input),
    update: (id, patch) => ipcRenderer.invoke(IPC.researchUpdate, id, patch),
    setTags: (id, tagIds) => ipcRenderer.invoke(IPC.researchSetTags, id, tagIds),
    importFiles: (files, folderId) => ipcRenderer.invoke(IPC.researchImportFiles, files, folderId),
    chooseFiles: (folderId) => ipcRenderer.invoke(IPC.researchChooseFiles, folderId),
    trash: (id) => ipcRenderer.invoke(IPC.researchTrash, id),
    restore: (id) => ipcRenderer.invoke(IPC.researchRestore, id),
    purge: (id) => ipcRenderer.invoke(IPC.researchPurge, id),
    emptyTrash: () => ipcRenderer.invoke(IPC.researchEmptyTrash),
    link: (input) => ipcRenderer.invoke(IPC.researchLinkAdd, input),
    unlink: (input) => ipcRenderer.invoke(IPC.researchLinkRemove, input),
    file: (id) => ipcRenderer.invoke(IPC.researchFile, id),
    preview: (id) => ipcRenderer.invoke(IPC.researchPreview, id),
    reveal: (id) => ipcRenderer.invoke(IPC.researchReveal, id),
    openUrl: (id) => ipcRenderer.invoke(IPC.researchOpenUrl, id)
  },

  search: {
    run: (query, replacement) => ipcRenderer.invoke(IPC.searchRun, query, replacement),
    replace: (request) => ipcRenderer.invoke(IPC.searchReplace, request),
    batches: () => ipcRenderer.invoke(IPC.searchBatches),
    undo: (batchId) => ipcRenderer.invoke(IPC.searchUndo, batchId),
    savedList: () => ipcRenderer.invoke(IPC.searchSavedList),
    savedCreate: (name, query) => ipcRenderer.invoke(IPC.searchSavedCreate, name, query),
    savedUpdate: (id, patch) => ipcRenderer.invoke(IPC.searchSavedUpdate, id, patch),
    savedDelete: (id) => ipcRenderer.invoke(IPC.searchSavedDelete, id)
  },

  stats: {
    overview: () => ipcRenderer.invoke(IPC.statsOverview),
    text: (scope) => ipcRenderer.invoke(IPC.statsText, scope),
    setDeadline: (day) => ipcRenderer.invoke(IPC.statsSetDeadline, day),
    exportCsv: (input) => ipcRenderer.invoke(IPC.statsExportCsv, input)
  },
  export: {
    preview: (options) => ipcRenderer.invoke(IPC.exportPreview, options),
    run: (options) => ipcRenderer.invoke(IPC.exportRun, options),
    templates: () => ipcRenderer.invoke(IPC.exportTemplates),
    saveTemplate: (name, options) => ipcRenderer.invoke(IPC.exportTemplateSave, name, options),
    deleteTemplate: (id) => ipcRenderer.invoke(IPC.exportTemplateDelete, id),
    cover: () => ipcRenderer.invoke(IPC.exportCover),
    pickCover: () => ipcRenderer.invoke(IPC.exportCoverPick),
    removeCover: () => ipcRenderer.invoke(IPC.exportCoverRemove),
    archive: () => ipcRenderer.invoke(IPC.exportArchive),
    reveal: () => ipcRenderer.invoke(IPC.exportReveal)
  },
  import: {
    choose: () => ipcRenderer.invoke(IPC.importChoose),
    preview: (token, options) => ipcRenderer.invoke(IPC.importPreview, token, options),
    apply: (input) => ipcRenderer.invoke(IPC.importApply, input),
    cancel: (token) => ipcRenderer.invoke(IPC.importCancel, token)
  },

  ai: {
    state: () => ipcRenderer.invoke(IPC.aiState),
    updateSettings: (patch) => ipcRenderer.invoke(IPC.aiUpdateSettings, patch),
    setKey: (key) => ipcRenderer.invoke(IPC.aiSetKey, key),
    clearKey: () => ipcRenderer.invoke(IPC.aiClearKey),
    setProjectEnabled: (enabled) => ipcRenderer.invoke(IPC.aiSetProjectEnabled, enabled),
    models: () => ipcRenderer.invoke(IPC.aiModels),
    chat: (request) => ipcRenderer.invoke(IPC.aiChat, request),
    assist: (request) => ipcRenderer.invoke(IPC.aiAssist, request),
    cancel: (requestId) => ipcRenderer.invoke(IPC.aiCancel, requestId),
    onStream: (handler) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: AiStreamEvent): void =>
        handler(payload)
      ipcRenderer.on(IPC.aiStream, listener)
      return () => {
        ipcRenderer.removeListener(IPC.aiStream, listener)
      }
    }
  },

  onFlushRequest: (handler) => {
    const listener = (): void => {
      // Quoi qu'il arrive, on répond : le processus principal ne doit pas attendre pour rien.
      handler().then(
        () => ipcRenderer.send(IPC.flushDone),
        () => ipcRenderer.send(IPC.flushDone)
      )
    }
    ipcRenderer.on(IPC.flushRequest, listener)
    return () => {
      ipcRenderer.removeListener(IPC.flushRequest, listener)
    }
  }
}

contextBridge.exposeInMainWorld('imagina', api)
