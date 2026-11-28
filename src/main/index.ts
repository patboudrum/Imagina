import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, shell } from 'electron'
import { IPC } from '@shared/ipc'
import { GrammarService } from './grammar/grammar-service'
import type { WorkerData } from './grammar/protocol'
import grammarWorkerPath from './grammar/worker?modulePath'
import { resolveGrammarVendorDir } from './grammar/vendor-dir'
import { WorkerGrammarProvider, type WorkerLike } from './grammar/worker-provider'
import type { AiService } from './ai/ai-service'
import { registerAiIpc } from './ai-ipc'
import { registerIpc } from './ipc'
import { registerResearchIpc } from './research-ipc'
import { registerSearchIpc } from './search-ipc'
import { registerExportIpc } from './export-ipc'
import { registerImportIpc } from './import-ipc'
import { registerStatsIpc } from './stats-ipc'
import { registerWorldIpc } from './world-ipc'
import { ProjectManager } from './project-manager'

// Wayland natif quand disponible (Fedora KDE), repli automatique sur X11.
app.commandLine.appendSwitch('ozone-platform-hint', 'auto')
app.commandLine.appendSwitch('enable-features', 'WaylandWindowDecorations')

const isDev = !app.isPackaged
const FLUSH_TIMEOUT_MS = 4000

let manager: ProjectManager
let grammarProvider: WorkerGrammarProvider
let aiService: AiService | undefined

/** Dossier de Grammalecte : `vendor/` en développement, ressources de l'application une fois empaquetée. */
function grammarVendorDir(): string {
  return resolveGrammarVendorDir({
    startDir: __dirname,
    resourcesPath: process.resourcesPath,
    isPackaged: app.isPackaged
  })
}

function createGrammarWorker(): WorkerLike {
  const workerData: WorkerData = { vendorDir: grammarVendorDir() }
  // Plafond mémoire : un moteur emballé ne doit jamais faire tomber l'application.
  return new Worker(grammarWorkerPath, {
    workerData,
    resourceLimits: { maxOldGenerationSizeMb: 1024 }
  }) as unknown as WorkerLike
}

/** Demande à l'interface d'enregistrer ce qui est en attente ; ne bloque jamais plus de 4 s. */
function requestFlush(win: BrowserWindow): Promise<void> {
  if (!manager.current || win.webContents.isDestroyed() || win.webContents.isCrashed()) {
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer)
      ipcMain.removeListener(IPC.flushDone, onDone)
      resolve()
    }
    const onDone = (event: Electron.IpcMainEvent): void => {
      if (event.sender === win.webContents) finish()
    }
    const timer = setTimeout(finish, FLUSH_TIMEOUT_MS)
    ipcMain.on(IPC.flushDone, onDone)
    win.webContents.send(IPC.flushRequest)
  })
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'IMAGINA',
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1b1a' : '#faf7f2',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false // la correction française est assurée par Grammalecte (soulignements de l'éditeur)
    }
  })

  win.once('ready-to-show', () => win.show())

  // L'interface suit l'état réel du plein écran (le système peut le quitter sans elle).
  // On envoie l'état de la fenêtre AU MOMENT de la notification, pas la valeur de l'évènement :
  // sous Windows les évènements arrivent de façon asynchrone, et une « sortie » tardive (F11
  // pressé juste après une sortie) ferait sinon quitter le mode alors que la fenêtre est de
  // nouveau en plein écran.
  const notifyFullScreen = (): void => {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(IPC.fullScreenChanged, win.isFullScreen())
    }
  }
  win.on('enter-full-screen', notifyFullScreen)
  win.on('leave-full-screen', notifyFullScreen)

  // Fermeture sûre : l'interface enregistre d'abord son texte en attente, puis le projet
  // est fermé proprement (sauvegarde, checkpoint de la base) avant de détruire la fenêtre.
  let closeApproved = false
  let closing = false
  win.on('close', (event) => {
    if (closeApproved) return
    event.preventDefault()
    if (closing) return
    closing = true
    void requestFlush(win).finally(() => {
      try {
        manager.close()
      } catch (error) {
        console.error('[imagina] erreur à la fermeture du projet', error)
      }
      closeApproved = true
      win.close()
    })
  })

  // Aucun lien externe ne s'ouvre dans l'application : navigateur système uniquement.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // La fenêtre ne navigue jamais ailleurs que vers la page de l'application (un fichier lâché
  // dans la fenêtre ne doit pas remplacer l'interface).
  win.webContents.on('will-navigate', (event, url) => {
    const appPage = pathToFileURL(join(__dirname, '../renderer/index.html')).href
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    const allowed = url.startsWith(appPage) || (devUrl ? url.startsWith(devUrl) : false)
    if (!allowed) event.preventDefault()
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

// Une seule instance : évite deux fenêtres écrivant dans le même projet.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    manager = new ProjectManager(join(app.getPath('userData'), 'recent-projects.json'), {
      settingsFile: join(app.getPath('userData'), 'settings.json')
    })
    grammarProvider = new WorkerGrammarProvider({ createWorker: createGrammarWorker })
    const grammar = new GrammarService(grammarProvider, () => manager.current)
    manager.onSessionChange((session) => {
      void grammar.onSessionChange(session).catch((error) => {
        console.error('[imagina] initialisation du correcteur', error)
      })
    })
    registerIpc(manager, grammar)
    registerWorldIpc(manager, grammar)
    registerResearchIpc(manager)
    registerSearchIpc(manager)
    registerStatsIpc(manager)
    registerExportIpc(manager)
    registerImportIpc(manager)
    aiService = registerAiIpc(manager)
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  // Filet de sécurité : le projet est toujours fermé proprement à la sortie.
  app.on('will-quit', () => {
    try {
      manager?.close()
    } catch (error) {
      console.error('[imagina] erreur à la fermeture du projet', error)
    }
    aiService?.cancel()
    void grammarProvider?.dispose()
  })
}
