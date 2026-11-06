import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type ImaginaApi } from '@shared/ipc'

// Surface minimale et typée exposée à l'interface (aucun accès Node direct).
const api: ImaginaApi = {
  setThemeSource: (source) => ipcRenderer.invoke(IPC.setThemeSource, source),
  getAppInfo: () => ipcRenderer.invoke(IPC.getAppInfo)
}

contextBridge.exposeInMainWorld('imagina', api)
