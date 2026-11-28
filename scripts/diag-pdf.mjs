// Diagnostic TEMPORAIRE (intégration continue Windows) : l'export PDF ne se termine pas sur
// windows-latest alors qu'il fonctionne sur un Windows 11 de bureau. Ce script fait passer
// `printToPDF` par quatre configurations pour isoler la cause.
//
// Usage : electron scripts/diag-pdf.mjs <variante> <fichier-résultat> [--no-sandbox]
//   app              : exactement la configuration de src/main/export-pdf.ts
//   options-simples  : idem sans PDF balisé ni signets
//   fenetre-libre    : fenêtre sans bac à sable, scripts permis, session par défaut
//   sans-gpu         : configuration de l'application + accélération matérielle coupée
//
// Le résultat (une ligne) est écrit dans le fichier : stdout d'une application graphique
// n'est pas fiable sous Windows.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow } from 'electron'

const [variant = 'app', resultFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const TIMEOUT_MS = 60_000
const started = Date.now()
const events = []
const log = (text) => events.push(`${Date.now() - started}ms ${text}`)

function finish(outcome) {
  const line = `${variant} : ${outcome} | ${events.join(' ; ')}`
  if (resultFile) writeFileSync(resultFile, line, 'utf8')
  console.log(line)
  app.exit(0)
}

if (variant === 'sans-gpu') app.disableHardwareAcceleration()

app.on('child-process-gone', (_e, details) => log(`processus ${details.type} : ${details.reason}`))

const paragraphs = Array.from(
  { length: 60 },
  (_, i) => `<h2>Chapitre ${i + 1}</h2><p>${'La brume recouvrait Aval. '.repeat(40)}</p>`
).join('')
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
@page { size: A5; margin: 18mm }
body { font-family: serif; font-size: 11pt }
h2 { break-before: page }
</style></head><body>${paragraphs}</body></html>`

app.whenReady().then(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'imagina-diag-pdf-'))
  const file = join(dir, 'export.html')
  writeFileSync(file, html, 'utf8')
  const pageUrl = pathToFileURL(file).href
  const timer = setTimeout(() => finish(`DÉLAI DÉPASSÉ (${TIMEOUT_MS} ms)`), TIMEOUT_MS)
  try {
    const free = variant === 'fenetre-libre'
    const win = new BrowserWindow({
      show: false,
      width: 900,
      height: 1200,
      webPreferences: free
        ? {}
        : {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            javascript: false,
            partition: `imagina-pdf-${Date.now()}`
          }
    })
    const contents = win.webContents
    contents.on('render-process-gone', (_e, d) => log(`rendu perdu : ${d.reason}`))
    contents.on('unresponsive', () => log('page non réactive'))
    contents.on('did-fail-load', (_e, code, desc) => log(`échec de chargement ${code} ${desc}`))
    contents.on('did-finish-load', () => log('chargement terminé'))
    if (!free) {
      contents.session.webRequest.onBeforeRequest((details, callback) => {
        callback({ cancel: !(details.url.startsWith('data:') || details.url === pageUrl) })
      })
    }
    log('chargement…')
    await win.loadFile(file)
    log('printToPDF…')
    const full = variant !== 'options-simples'
    const pdf = await contents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
      ...(full ? { generateDocumentOutline: true, generateTaggedPDF: true } : {})
    })
    clearTimeout(timer)
    log(`PDF de ${pdf.length} octets`)
    win.destroy()
    rmSync(dir, { recursive: true, force: true })
    finish('OK')
  } catch (error) {
    clearTimeout(timer)
    finish(`ERREUR ${error instanceof Error ? error.message : String(error)}`)
  }
})
