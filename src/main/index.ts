import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, Menu, nativeTheme, shell } from 'electron'
import { IPC, isThemeSource, type AppInfo } from '@shared/ipc'

// Wayland natif quand disponible (Fedora KDE), repli automatique sur X11.
app.commandLine.appendSwitch('ozone-platform-hint', 'auto')
app.commandLine.appendSwitch('enable-features', 'WaylandWindowDecorations')

const isDev = !app.isPackaged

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
      spellcheck: false // la correction française viendra de Grammalecte (phase 5)
    }
  })

  win.once('ready-to-show', () => win.show())

  // Aucun lien externe ne s'ouvre dans l'application : navigateur système uniquement.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (
      !url.startsWith('file://') &&
      !url.startsWith(process.env['ELECTRON_RENDERER_URL'] ?? '\0')
    ) {
      event.preventDefault()
    }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

function registerIpc(): void {
  ipcMain.handle(IPC.setThemeSource, (_event, source: unknown) => {
    if (!isThemeSource(source)) throw new Error('Thème invalide')
    nativeTheme.themeSource = source
  })
  ipcMain.handle(IPC.getAppInfo, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  }))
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
    registerIpc()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
