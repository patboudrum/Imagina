import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { normalizeWebUrl } from '@shared/research'
import {
  parseFolderName,
  parseIdList,
  parseImportFiles,
  parseLinkInput,
  parseResearchCreate,
  parseResearchPatch
} from '@shared/research-validation'
import { parseNodeId } from '@shared/validation'
import type { ProjectManager } from './project-manager'

// Textes des boîtes de dialogue natives (processus principal, hors i18n de l'interface).
const DIALOG_TEXT = {
  chooseFiles: 'Importer des documents de recherche',
  allFiles: 'Tous les fichiers'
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

/** Canaux IPC de la Recherche (documents, dossiers, fichiers importés, liens). */
export function registerResearchIpc(manager: ProjectManager): void {
  const session = (): ReturnType<ProjectManager['requireSession']> => manager.requireSession()
  const optionalId = (value: unknown): number | null =>
    value === null || value === undefined ? null : parseNodeId(value)

  ipcMain.handle(IPC.researchLoad, () => guarded(() => session().getResearch()))

  ipcMain.handle(IPC.researchGet, (_event, id: unknown) =>
    guarded(() => session().getResearchDetail(parseNodeId(id)))
  )

  ipcMain.handle(IPC.researchFolderCreate, (_event, name: unknown) =>
    guarded(() => session().createResearchFolder(parseFolderName(name)))
  )

  ipcMain.handle(IPC.researchFolderRename, (_event, id: unknown, name: unknown) =>
    guarded(() => session().renameResearchFolder(parseNodeId(id), parseFolderName(name)))
  )

  ipcMain.handle(IPC.researchFolderDelete, (_event, id: unknown) =>
    guarded(() => session().deleteResearchFolder(parseNodeId(id)))
  )

  ipcMain.handle(IPC.researchCreate, (_event, raw: unknown) =>
    guarded(() => session().createResearchItem(parseResearchCreate(raw)))
  )

  ipcMain.handle(IPC.researchUpdate, (_event, id: unknown, patch: unknown) =>
    guarded(() => session().updateResearchItem(parseNodeId(id), parseResearchPatch(patch)))
  )

  ipcMain.handle(IPC.researchSetTags, (_event, id: unknown, tagIds: unknown) =>
    guarded(() => session().setResearchTags(parseNodeId(id), parseIdList(tagIds)))
  )

  ipcMain.handle(IPC.researchImportFiles, (_event, files: unknown, folderId: unknown) =>
    guarded(() => session().importResearchFiles(parseImportFiles(files), optionalId(folderId)))
  )

  ipcMain.handle(IPC.researchChooseFiles, (event, folderId: unknown) =>
    guarded(async () => {
      const folder = optionalId(folderId)
      session() // un projet doit être ouvert avant d'ouvrir une boîte de dialogue
      const options = {
        title: DIALOG_TEXT.chooseFiles,
        defaultPath: app.getPath('documents'),
        properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
        filters: [{ name: DIALOG_TEXT.allFiles, extensions: ['*'] }]
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      if (picked.canceled || picked.filePaths.length === 0) return null
      // Le projet a pu être fermé pendant la boîte de dialogue.
      return session().importResearchPaths(picked.filePaths, folder)
    })
  )

  ipcMain.handle(IPC.researchTrash, (_event, id: unknown) =>
    guarded(() => session().trashResearchItem(parseNodeId(id)))
  )

  ipcMain.handle(IPC.researchRestore, (_event, id: unknown) =>
    guarded(() => session().restoreResearchItem(parseNodeId(id)))
  )

  ipcMain.handle(IPC.researchPurge, (_event, id: unknown) =>
    guarded(() => session().purgeResearchItem(parseNodeId(id)))
  )

  ipcMain.handle(IPC.researchEmptyTrash, () => guarded(() => session().emptyResearchTrash()))

  ipcMain.handle(IPC.researchLinkAdd, (_event, raw: unknown) =>
    guarded(() => {
      const input = parseLinkInput(raw)
      return session().addResearchLink(input.itemId, input.kind, input.targetId)
    })
  )

  ipcMain.handle(IPC.researchLinkRemove, (_event, raw: unknown) =>
    guarded(() => {
      const input = parseLinkInput(raw)
      return session().removeResearchLink(input.itemId, input.kind, input.targetId)
    })
  )

  ipcMain.handle(IPC.researchFile, (_event, id: unknown) =>
    guarded(() => session().getResearchFile(parseNodeId(id)))
  )

  ipcMain.handle(IPC.researchPreview, (_event, id: unknown) =>
    guarded(() => session().getResearchPreview(parseNodeId(id)))
  )

  // Le fichier est seulement MONTRÉ dans le gestionnaire de fichiers : jamais exécuté.
  ipcMain.handle(IPC.researchReveal, (_event, id: unknown) =>
    guarded(() => {
      shell.showItemInFolder(session().getResearchFilePath(parseNodeId(id)))
      return null
    })
  )

  // Seules les adresses http(s) enregistrées par l'application s'ouvrent (jamais un chemin ni un autre schéma).
  ipcMain.handle(IPC.researchOpenUrl, (_event, id: unknown) =>
    guarded(async () => {
      const url = normalizeWebUrl(session().getResearchUrl(parseNodeId(id)))
      if (url === null) throw new AppError('invalid-input')
      await shell.openExternal(url)
      return null
    })
  )
}
