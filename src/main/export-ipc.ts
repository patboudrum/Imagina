import { extname, join } from 'node:path'
import { statSync } from 'node:fs'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import {
  EXPORT_FORMATS,
  FORMAT_EXTENSION,
  effectiveOptions,
  type CoverInfo,
  type ExportFormat
} from '@shared/export'
import {
  parseExportOptions,
  parseTemplateName,
  parseTemplateOptions,
  parseUserTemplateId
} from '@shared/export-validation'
import { writeFileAtomic } from './data/atomic-file'
import { renderPdf } from './export-pdf'
import {
  composeBook,
  coverDataUrl,
  renderPdfHtml,
  renderPreview,
  suggestedFileName,
  writeExportFile
} from './export/export-service'
import type { CoverImage } from './export/image'
import { sanitizeFolderName } from './data/project-folder'
import type { ProjectManager } from './project-manager'

// Textes des boîtes de dialogue natives (processus principal, hors i18n de l'interface).
const DIALOG_TEXT = {
  saveExport: 'Enregistrer l’export',
  saveArchive: 'Enregistrer l’archive du projet',
  chooseCover: 'Choisir une couverture (PNG ou JPEG)',
  images: 'Images PNG ou JPEG',
  archiveFilter: 'Archive ZIP',
  formats: {
    pdf: 'Document PDF',
    epub: 'Livre numérique EPUB',
    docx: 'Document Word',
    txt: 'Texte brut',
    md: 'Markdown',
    html: 'Page web HTML'
  } satisfies Record<ExportFormat, string>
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

function toInfo(cover: CoverImage | null): CoverInfo | null {
  const dataUrl = coverDataUrl(cover)
  return cover && dataUrl ? { dataUrl, bytes: cover.data.length } : null
}

/** Canaux IPC de l'export : aperçu, export, modèles, couverture, archive du projet. */
export function registerExportIpc(manager: ProjectManager): void {
  const session = (): ReturnType<ProjectManager['requireSession']> => manager.requireSession()
  // Seul le dernier fichier écrit par cette session peut être « affiché dans le dossier ».
  let lastExported: string | null = null

  const showSave = async (
    win: BrowserWindow | null,
    options: Electron.SaveDialogOptions
  ): Promise<string | null> => {
    const picked = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)
    return picked.canceled || !picked.filePath ? null : picked.filePath
  }

  ipcMain.handle(IPC.exportPreview, (_event, raw: unknown) =>
    guarded(() => {
      const options = parseExportOptions(raw)
      const s = session()
      const cover = effectiveOptions(options).content.cover ? s.getExportCover() : null
      return renderPreview(s.getExportSource(), options, cover)
    })
  )

  ipcMain.handle(IPC.exportRun, (event, raw: unknown) =>
    guarded(async () => {
      const options = parseExportOptions(raw)
      const s = session()
      const source = s.getExportSource()
      const cover = effectiveOptions(options).content.cover ? s.getExportCover() : null
      const book = composeBook(source, options) // `nothing-to-export` avant toute boîte de dialogue

      const format = options.format
      if (!(EXPORT_FORMATS as readonly string[]).includes(format))
        throw new AppError('invalid-input')
      const picked = await showSave(BrowserWindow.fromWebContents(event.sender), {
        title: DIALOG_TEXT.saveExport,
        defaultPath: join(app.getPath('documents'), suggestedFileName(source, options)),
        filters: [{ name: DIALOG_TEXT.formats[format], extensions: [FORMAT_EXTENSION[format]] }]
      })
      if (picked === null) return null
      const wanted = `.${FORMAT_EXTENSION[format]}`
      const path = extname(picked).toLowerCase() === wanted ? picked : `${picked}${wanted}`

      try {
        if (format === 'pdf') {
          writeFileAtomic(path, await renderPdf(renderPdfHtml(book, options, cover)))
        } else {
          writeExportFile(path, book, options, cover)
        }
      } catch (error) {
        if (error instanceof AppError) throw error
        throw new AppError('io-error', String(error))
      }
      lastExported = path
      return { path, words: book.words, scenes: book.scenes, bytes: statSync(path).size }
    })
  )

  ipcMain.handle(IPC.exportTemplates, () => guarded(() => session().listExportTemplates()))

  ipcMain.handle(IPC.exportTemplateSave, (_event, name: unknown, options: unknown) =>
    guarded(() =>
      session().saveExportTemplate(parseTemplateName(name), parseTemplateOptions(options))
    )
  )

  ipcMain.handle(IPC.exportTemplateDelete, (_event, id: unknown) =>
    guarded(() => session().deleteExportTemplate(parseUserTemplateId(id)))
  )

  ipcMain.handle(IPC.exportCover, () => guarded(() => toInfo(session().getExportCover())))

  ipcMain.handle(IPC.exportCoverPick, (event) =>
    guarded(async () => {
      const s = session()
      const options = {
        title: DIALOG_TEXT.chooseCover,
        defaultPath: app.getPath('pictures'),
        properties: ['openFile'] as Array<'openFile'>,
        filters: [{ name: DIALOG_TEXT.images, extensions: ['png', 'jpg', 'jpeg'] }]
      }
      const win = BrowserWindow.fromWebContents(event.sender)
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      const file = picked.filePaths[0]
      if (picked.canceled || !file) return null
      return toInfo(s.setExportCover(file))
    })
  )

  ipcMain.handle(IPC.exportCoverRemove, () =>
    guarded(() => {
      session().clearExportCover()
      return null
    })
  )

  ipcMain.handle(IPC.exportArchive, (event) =>
    guarded(async () => {
      const s = session()
      const stamp = new Date().toISOString().slice(0, 10)
      const name = `${sanitizeFolderName(s.getMeta().title)} – archive ${stamp}.zip`
      const picked = await showSave(BrowserWindow.fromWebContents(event.sender), {
        title: DIALOG_TEXT.saveArchive,
        defaultPath: join(app.getPath('documents'), name),
        filters: [{ name: DIALOG_TEXT.archiveFilter, extensions: ['zip'] }]
      })
      if (picked === null) return null
      const path = extname(picked).toLowerCase() === '.zip' ? picked : `${picked}.zip`
      const { files, bytes } = s.createArchive(path)
      lastExported = path
      return { path, files, bytes }
    })
  )

  ipcMain.handle(IPC.exportReveal, () =>
    guarded(() => {
      if (lastExported === null) return false
      shell.showItemInFolder(lastExported)
      return true
    })
  )
}
