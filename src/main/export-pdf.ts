import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow } from 'electron'
import { AppError } from '@shared/errors'

const PDF_TIMEOUT_MS = 180_000

/**
 * Imprime un document HTML en PDF avec Chromium. Le document est écrit dans un dossier
 * temporaire, chargé dans une fenêtre cachée SANS script, SANS accès réseau et avec sa propre
 * session (rien n'est partagé avec l'application) ; la taille de page, les marges, les
 * numéros et l'en-tête viennent de ses règles `@page` (`preferCSSPageSize`).
 */
export async function renderPdf(html: string): Promise<Buffer> {
  const dir = mkdtempSync(join(app.getPath('temp'), 'imagina-pdf-'))
  const file = join(dir, 'export.html')
  const pageUrl = pathToFileURL(file).href
  let win: BrowserWindow | null = null
  const timer = { id: undefined as NodeJS.Timeout | undefined }
  try {
    writeFileSync(file, html, 'utf8')
    win = new BrowserWindow({
      show: false,
      width: 900,
      height: 1200,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: false,
        // Session isolée et éphémère : ni cookies ni cache de l'application.
        partition: `imagina-pdf-${Date.now()}`
      }
    })
    const contents = win.webContents
    // Le document est autonome : toute autre requête (réseau, fichier) est refusée.
    contents.session.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: !(details.url.startsWith('data:') || details.url === pageUrl) })
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => event.preventDefault())

    const work = (async (): Promise<Buffer> => {
      await win!.loadFile(file)
      return contents.printToPDF({
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false,
        // Signets (parties, chapitres) et PDF balisé : navigation et lecteurs d'écran.
        generateDocumentOutline: true,
        generateTaggedPDF: true
      })
    })()
    const timeout = new Promise<never>((_, reject) => {
      timer.id = setTimeout(() => reject(new AppError('export-failed')), PDF_TIMEOUT_MS)
    })
    return await Promise.race([work, timeout])
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('export-failed', String(error))
  } finally {
    clearTimeout(timer.id)
    if (win && !win.isDestroyed()) win.destroy()
    rmSync(dir, { recursive: true, force: true })
  }
}
