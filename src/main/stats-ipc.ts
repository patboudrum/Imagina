import { BrowserWindow, dialog, ipcMain } from 'electron'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { parseCsvExport, parseDeadline, parseTextScope } from '@shared/stats-validation'
import { writeFileAtomic } from './data/atomic-file'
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

/** Canaux IPC des statistiques : lecture, analyse du texte, date limite, export CSV. */
export function registerStatsIpc(manager: ProjectManager): void {
  const session = (): ReturnType<ProjectManager['requireSession']> => manager.requireSession()

  ipcMain.handle(IPC.statsOverview, () => guarded(() => session().getStatsOverview()))

  ipcMain.handle(IPC.statsText, (_event, scope: unknown) =>
    guarded(() => session().getTextStats(parseTextScope(scope)))
  )

  ipcMain.handle(IPC.statsSetDeadline, (_event, day: unknown) =>
    guarded(() => session().setDeadline(parseDeadline(day)))
  )

  // Export CSV : l'interface fournit le contenu, l'utilisateur choisit l'emplacement dans la
  // boîte de dialogue native ; `null` si annulé. UTF-8 avec BOM pour qu'Excel lise les accents.
  ipcMain.handle(IPC.statsExportCsv, (event, input: unknown) =>
    guarded(async () => {
      const { fileName, content } = parseCsvExport(input)
      const options = {
        defaultPath: fileName,
        filters: [{ name: 'CSV', extensions: ['csv'] }]
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const picked = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options)
      if (picked.canceled || !picked.filePath) return null
      try {
        writeFileAtomic(picked.filePath, `\uFEFF${content}`)
      } catch {
        throw new AppError('io-error')
      }
      return picked.filePath
    })
  )
}
