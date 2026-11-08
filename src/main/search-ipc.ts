import { ipcMain } from 'electron'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import {
  parseReplaceRequest,
  parseReplacement,
  parseSavedSearchName,
  parseSearchQuery
} from '@shared/search-validation'
import { parseNodeId } from '@shared/validation'
import type { ProjectManager } from './project-manager'

async function guarded<T>(fn: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return ok(await fn())
  } catch (error) {
    if (error instanceof AppError) return fail(error.code)
    console.error('[imagina] erreur inattendue', error)
    return fail('unknown')
  }
}

/** Canaux IPC de la recherche avancée : recherche, remplacement annulable, recherches enregistrées. */
export function registerSearchIpc(manager: ProjectManager): void {
  const session = (): ReturnType<ProjectManager['requireSession']> => manager.requireSession()

  ipcMain.handle(IPC.searchRun, (_event, query: unknown, replacement: unknown) =>
    guarded(() =>
      session().search(
        parseSearchQuery(query),
        replacement === null || replacement === undefined ? null : parseReplacement(replacement)
      )
    )
  )

  ipcMain.handle(IPC.searchReplace, (_event, request: unknown) =>
    guarded(() => session().replaceAll(parseReplaceRequest(request)))
  )

  ipcMain.handle(IPC.searchBatches, () => guarded(() => session().listReplaceBatches()))

  ipcMain.handle(IPC.searchUndo, (_event, batchId: unknown) =>
    guarded(() => session().undoReplace(parseNodeId(batchId)))
  )

  ipcMain.handle(IPC.searchSavedList, () => guarded(() => session().listSavedSearches()))

  ipcMain.handle(IPC.searchSavedCreate, (_event, name: unknown, query: unknown) =>
    guarded(() => session().createSavedSearch(parseSavedSearchName(name), parseSearchQuery(query)))
  )

  ipcMain.handle(IPC.searchSavedUpdate, (_event, id: unknown, patch: unknown) =>
    guarded(() => {
      if (typeof patch !== 'object' || patch === null) throw new AppError('invalid-input')
      const p = patch as Record<string, unknown>
      return session().updateSavedSearch(parseNodeId(id), {
        ...(p['name'] !== undefined ? { name: parseSavedSearchName(p['name']) } : {}),
        ...(p['query'] !== undefined ? { query: parseSearchQuery(p['query']) } : {})
      })
    })
  )

  ipcMain.handle(IPC.searchSavedDelete, (_event, id: unknown) =>
    guarded(() => session().deleteSavedSearch(parseNodeId(id)))
  )
}
