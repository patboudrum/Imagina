import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { parseImportApply, parseImportOptions, parseImportToken } from '@shared/import'
import { restoreArchive } from './data/archive-restore'
import {
  PendingImport,
  applyImport,
  buildPreview,
  initialOptions,
  loadImportFile
} from './import/import-service'
import type { ProjectManager } from './project-manager'

// Textes des boîtes de dialogue natives (processus principal, hors i18n de l'interface).
const DIALOG_TEXT = {
  chooseImport: 'Importer un manuscrit',
  manuscripts: 'Manuscrits (Word, Markdown, texte)',
  chooseArchive: 'Restaurer une archive de projet',
  archives: 'Archive ZIP',
  chooseParent: 'Choisir le dossier où restaurer le projet'
} as const

async function guarded<T>(fn: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return ok(await fn())
  } catch (error) {
    if (error instanceof AppError) return fail(error.code)
    console.error('[imagina] erreur inattendue', error)
    return fail('unknown')
  }
}

/** Canaux IPC de l'import d'un manuscrit et de la restauration d'une archive de projet. */
export function registerImportIpc(manager: ProjectManager): void {
  const pending = new PendingImport()
  // L'import en attente appartient au projet ouvert quand il a été choisi.
  let pendingDir: string | null = null

  const loaded = (token: unknown): ReturnType<PendingImport['get']> => {
    const session = manager.requireSession()
    if (pendingDir !== session.dir) throw new AppError('import-expired')
    return pending.get(parseImportToken(token))
  }

  const pick = async (
    win: BrowserWindow | null,
    options: Electron.OpenDialogOptions
  ): Promise<string | null> => {
    const picked = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    return picked.canceled || !picked.filePaths[0] ? null : picked.filePaths[0]
  }

  ipcMain.handle(IPC.importChoose, (event) =>
    guarded(async () => {
      const session = manager.requireSession()
      const file = await pick(BrowserWindow.fromWebContents(event.sender), {
        title: DIALOG_TEXT.chooseImport,
        defaultPath: app.getPath('documents'),
        properties: ['openFile'],
        filters: [{ name: DIALOG_TEXT.manuscripts, extensions: ['docx', 'md', 'markdown', 'txt'] }]
      })
      if (file === null) return null
      // Le projet a pu être fermé ou remplacé pendant la boîte de dialogue.
      if (manager.requireSession() !== session) throw new AppError('no-project')
      const result = loadImportFile(file)
      pending.set(result)
      pendingDir = session.dir
      return buildPreview(result, initialOptions(result))
    })
  )

  ipcMain.handle(IPC.importPreview, (_event, token: unknown, options: unknown) =>
    guarded(() => buildPreview(loaded(token), parseImportOptions(options)))
  )

  ipcMain.handle(IPC.importApply, (_event, raw: unknown) =>
    guarded(() => {
      const input = parseImportApply(raw)
      const outcome = applyImport(manager.requireSession(), loaded(input.token), input)
      pending.clear(input.token)
      return outcome
    })
  )

  ipcMain.handle(IPC.importCancel, (_event, token: unknown) =>
    guarded(() => {
      pending.clear(parseImportToken(token))
      return null
    })
  )

  ipcMain.handle(IPC.projectRestoreArchive, (event) =>
    guarded(async () => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const zip = await pick(win, {
        title: DIALOG_TEXT.chooseArchive,
        defaultPath: app.getPath('documents'),
        properties: ['openFile'],
        filters: [{ name: DIALOG_TEXT.archives, extensions: ['zip'] }]
      })
      if (zip === null) return null
      const parent = await pick(win, {
        title: DIALOG_TEXT.chooseParent,
        defaultPath: app.getPath('documents'),
        properties: ['openDirectory', 'createDirectory']
      })
      if (parent === null) return null
      const dir = restoreArchive(zip, parent)
      return manager.open(dir)
    })
  )
}
