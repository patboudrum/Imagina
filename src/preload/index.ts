import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type ImaginaApi } from '@shared/ipc'

// Surface minimale et typée exposée à l'interface (aucun accès Node direct).
const api: ImaginaApi = {
  setThemeSource: (source) => ipcRenderer.invoke(IPC.setThemeSource, source),
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo),

  projects: {
    create: (input) => ipcRenderer.invoke(IPC.projectCreate, input),
    open: (path) => ipcRenderer.invoke(IPC.projectOpen, path),
    close: () => ipcRenderer.invoke(IPC.projectClose),
    current: () => ipcRenderer.invoke(IPC.projectCurrent),
    listRecent: () => ipcRenderer.invoke(IPC.projectListRecent),
    forgetRecent: (path) => ipcRenderer.invoke(IPC.projectForgetRecent, path)
  },

  nodes: {
    create: (input) => ipcRenderer.invoke(IPC.nodeCreate, input),
    get: (id) => ipcRenderer.invoke(IPC.nodeGet, id),
    saveContent: (input) => ipcRenderer.invoke(IPC.nodeSaveContent, input),
    rename: (id, title) => ipcRenderer.invoke(IPC.nodeRename, id, title)
  },

  backups: {
    create: () => ipcRenderer.invoke(IPC.backupCreate),
    list: () => ipcRenderer.invoke(IPC.backupList)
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
