import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { parseNodeId } from '@shared/validation'
import {
  parseCategoryInput,
  parseCategoryPatch,
  parseEntityCreate,
  parseEntityPatch,
  parsePresence,
  parseRelationInput,
  parseRelationLabel
} from '@shared/world-validation'
import type { GrammarService } from './grammar/grammar-service'
import type { WorldOutcome } from './data/project-session'
import type { ProjectManager } from './project-manager'

// Textes des boîtes de dialogue natives (processus principal, hors i18n de l'interface).
const DIALOG_TEXT = {
  chooseImage: 'Choisir une image pour la fiche',
  images: 'Images'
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

/** Canaux IPC du Monde (fiches, relations, liens avec les scènes, images). */
export function registerWorldIpc(manager: ProjectManager, grammar: GrammarService): void {
  /** Applique une opération qui peut changer les noms : le correcteur relit son dictionnaire. */
  const withDictionary = async <T>(outcome: WorldOutcome<T>): Promise<T> => {
    if (outcome.dictionaryChanged) await grammar.reloadDictionary()
    return outcome.value
  }

  ipcMain.handle(IPC.worldLoad, () => guarded(() => manager.requireSession().getWorld()))

  ipcMain.handle(IPC.worldGet, (_event, id: unknown) =>
    guarded(() => manager.requireSession().getEntity(parseNodeId(id)))
  )

  ipcMain.handle(IPC.worldCategoryCreate, (_event, raw: unknown) =>
    guarded(() => {
      const input = parseCategoryInput(raw)
      return manager.requireSession().createWorldCategory(input.name, input.singular, input.color)
    })
  )

  ipcMain.handle(IPC.worldCategoryUpdate, (_event, id: unknown, patch: unknown) =>
    guarded(() =>
      manager.requireSession().updateWorldCategory(parseNodeId(id), parseCategoryPatch(patch))
    )
  )

  ipcMain.handle(IPC.worldCategoryDelete, (_event, id: unknown) =>
    guarded(() => manager.requireSession().deleteWorldCategory(parseNodeId(id)))
  )

  ipcMain.handle(IPC.worldEntityCreate, (_event, raw: unknown) =>
    guarded(async () =>
      withDictionary(manager.requireSession().createEntity(parseEntityCreate(raw)))
    )
  )

  ipcMain.handle(IPC.worldEntityUpdate, (_event, id: unknown, patch: unknown) =>
    guarded(async () =>
      withDictionary(
        manager.requireSession().updateEntity(parseNodeId(id), parseEntityPatch(patch))
      )
    )
  )

  ipcMain.handle(IPC.worldEntityTrash, (_event, id: unknown) =>
    guarded(async () => withDictionary(manager.requireSession().trashEntity(parseNodeId(id))))
  )

  ipcMain.handle(IPC.worldEntityRestore, (_event, id: unknown) =>
    guarded(async () => withDictionary(manager.requireSession().restoreEntity(parseNodeId(id))))
  )

  ipcMain.handle(IPC.worldEntityPurge, (_event, id: unknown) =>
    guarded(async () => withDictionary(manager.requireSession().purgeEntity(parseNodeId(id))))
  )

  ipcMain.handle(IPC.worldEmptyTrash, () =>
    guarded(async () => withDictionary(manager.requireSession().emptyEntityTrash()))
  )

  ipcMain.handle(IPC.worldRelationAdd, (_event, raw: unknown) =>
    guarded(() => {
      const input = parseRelationInput(raw)
      return manager.requireSession().addEntityRelation(input.fromId, input.toId, input.label)
    })
  )

  ipcMain.handle(IPC.worldRelationUpdate, (_event, id: unknown, label: unknown) =>
    guarded(() =>
      manager.requireSession().updateEntityRelation(parseNodeId(id), parseRelationLabel(label))
    )
  )

  ipcMain.handle(IPC.worldRelationRemove, (_event, id: unknown) =>
    guarded(() => manager.requireSession().removeEntityRelation(parseNodeId(id)))
  )

  ipcMain.handle(IPC.worldOccurrences, (_event, id: unknown) =>
    guarded(() => manager.requireSession().getEntityOccurrences(parseNodeId(id)))
  )

  ipcMain.handle(IPC.worldSceneEntities, (_event, id: unknown) =>
    guarded(() => manager.requireSession().getSceneEntities(parseNodeId(id)))
  )

  ipcMain.handle(IPC.worldSetPresence, (_event, raw: unknown) =>
    guarded(() => {
      const input = parsePresence(raw)
      return manager.requireSession().setScenePresence(input.nodeId, input.entityId, input.present)
    })
  )

  ipcMain.handle(IPC.worldChooseImage, (event, id: unknown) =>
    guarded(async () => {
      const entityId = parseNodeId(id)
      const session = manager.requireSession()
      session.getEntity(entityId) // la fiche doit exister avant d'ouvrir une boîte de dialogue
      const options = {
        title: DIALOG_TEXT.chooseImage,
        defaultPath: app.getPath('pictures'),
        properties: ['openFile'] as Array<'openFile'>,
        filters: [{ name: DIALOG_TEXT.images, extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }]
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      const file = picked.filePaths[0]
      if (picked.canceled || !file) return null
      // Le projet a pu être fermé pendant la boîte de dialogue.
      return manager.requireSession().setEntityImage(entityId, file)
    })
  )

  ipcMain.handle(IPC.worldClearImage, (_event, id: unknown) =>
    guarded(() => manager.requireSession().clearEntityImage(parseNodeId(id)))
  )

  ipcMain.handle(IPC.worldImage, (_event, id: unknown) =>
    guarded(() => manager.requireSession().getEntityImageUrl(parseNodeId(id)))
  )
}
