import { isAbsolute } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC, isThemeSource, type AppInfo } from '@shared/ipc'
import {
  parseCreateNode,
  parseNewProjectInput,
  parseNodeId,
  parseNodeTitle
} from '@shared/validation'
import { isDocJson } from '@shared/prosemirror-text'
import type { OpenedProject } from '@shared/project'
import type { ProjectManager } from './project-manager'

// Textes des boîtes de dialogue natives (processus principal, hors i18n de l'interface).
const DIALOG_TEXT = {
  chooseParent: 'Choisir le dossier où créer le projet',
  chooseProject: 'Ouvrir un projet IMAGINA (dossier .imagina)'
} as const

/** Convertit toute exception en résultat typé (les messages d'erreur d'Electron sont peu fiables). */
function toResult<T>(fn: () => T): Result<T> {
  try {
    return ok(fn())
  } catch (error) {
    if (error instanceof AppError) return fail(error.code)
    console.error('[imagina] erreur inattendue', error)
    return fail('unknown')
  }
}

function windowOf(event: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

export function registerIpc(manager: ProjectManager): void {
  ipcMain.handle(IPC.setThemeSource, (_event, source: unknown) => {
    if (!isThemeSource(source)) throw new Error('Thème invalide')
    nativeTheme.themeSource = source
  })

  ipcMain.handle(IPC.getAppInfo, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  }))

  // ── Projets ──────────────────────────────────────────────────────────────

  ipcMain.handle(
    IPC.projectCreate,
    async (event, raw: unknown): Promise<Result<OpenedProject | null>> => {
      let input
      try {
        input = parseNewProjectInput(raw)
      } catch (error) {
        return error instanceof AppError ? fail(error.code) : fail('unknown')
      }
      const options = {
        title: DIALOG_TEXT.chooseParent,
        defaultPath: app.getPath('documents'),
        properties: ['openDirectory', 'createDirectory'] as Array<
          'openDirectory' | 'createDirectory'
        >
      }
      const win = windowOf(event)
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      const parent = picked.filePaths[0]
      if (picked.canceled || !parent) return ok(null)
      return toResult(() => manager.create(parent, input))
    }
  )

  ipcMain.handle(
    IPC.projectOpen,
    async (event, path: unknown): Promise<Result<OpenedProject | null>> => {
      let dir: string | undefined
      if (path !== undefined) {
        // Un chemin fourni par l'interface doit provenir de la liste des projets récents.
        if (typeof path !== 'string' || !isAbsolute(path) || !manager.isRecent(path)) {
          return fail('invalid-input')
        }
        dir = path
      } else {
        const options = {
          title: DIALOG_TEXT.chooseProject,
          defaultPath: app.getPath('documents'),
          properties: ['openDirectory'] as Array<'openDirectory'>
        }
        const win = windowOf(event)
        const picked = win
          ? await dialog.showOpenDialog(win, options)
          : await dialog.showOpenDialog(options)
        dir = picked.filePaths[0]
        if (picked.canceled || !dir) return ok(null)
      }
      const target = dir
      return toResult(() => manager.open(target))
    }
  )

  ipcMain.handle(IPC.projectClose, () =>
    toResult(() => {
      manager.close()
      return null
    })
  )

  ipcMain.handle(IPC.projectCurrent, () =>
    toResult(() => manager.current?.getOpenedProject() ?? null)
  )

  ipcMain.handle(IPC.projectListRecent, () => manager.listRecent())

  ipcMain.handle(IPC.projectForgetRecent, (_event, path: unknown) => {
    if (typeof path === 'string') manager.forgetRecent(path)
  })

  // ── Nœuds ────────────────────────────────────────────────────────────────

  ipcMain.handle(IPC.nodeCreate, (_event, raw: unknown) =>
    toResult(() => manager.requireSession().createNode(parseCreateNode(raw)))
  )

  ipcMain.handle(IPC.nodeGet, (_event, id: unknown) =>
    toResult(() => manager.requireSession().getNode(parseNodeId(id)))
  )

  ipcMain.handle(IPC.nodeSaveContent, (_event, raw: unknown) =>
    toResult(() => {
      const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
      const contentJson = v['contentJson']
      if (!isDocJson(contentJson)) throw new AppError('invalid-input')
      return manager.requireSession().saveContent(parseNodeId(v['id']), contentJson)
    })
  )

  ipcMain.handle(IPC.nodeRename, (_event, id: unknown, title: unknown) =>
    toResult(() => manager.requireSession().renameNode(parseNodeId(id), parseNodeTitle(title)))
  )

  // ── Sauvegardes ──────────────────────────────────────────────────────────

  ipcMain.handle(IPC.backupCreate, () =>
    toResult(() => manager.requireSession().createBackup('manual'))
  )

  ipcMain.handle(IPC.backupList, () => toResult(() => manager.requireSession().listBackups()))
}
