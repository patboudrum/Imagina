// Génère build/icon.png (1024 × 1024, fond transparent) à partir de build/icon.svg, puis les tailles
// standard des thèmes d'icônes Linux dans build/icons/ (16x16.png … 512x512.png).
// Usage : npm run icon   (Electron rastérise le SVG : aucune dépendance supplémentaire)
//
// electron-builder fabrique lui-même l'icône Windows (.ico, toutes tailles) à partir de icon.png.
// Sous Linux, il installe chaque PNG de build/icons/ dans hicolor/NxN/apps : sans ce dossier, il
// n'installerait que le 1024 px, taille que le thème hicolor ne déclare pas (index.theme s'arrête à
// 512) ; KDE ne trouve alors pas l'icône « imagina » et la barre des tâches n'en affiche aucune.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow } from 'electron'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SIZE = 1024
const LINUX_SIZES = [16, 24, 32, 48, 64, 128, 256, 512]

app.whenReady().then(async () => {
  try {
    const svg = readFileSync(join(root, 'build', 'icon.svg'), 'utf8')
    const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}svg{display:block;width:${SIZE}px;height:${SIZE}px}</style>${svg}`
    // Rendu hors écran (logiciel) : fiable sans GPU, et l'image garde son canal alpha.
    const win = new BrowserWindow({
      show: false,
      width: SIZE,
      height: SIZE,
      useContentSize: true,
      frame: false,
      transparent: true,
      webPreferences: { javascript: false, sandbox: true, offscreen: true }
    })
    win.webContents.setFrameRate(1)
    const painted = new Promise((resolveImage) => {
      let loaded = false
      win.webContents.once('did-finish-load', () => (loaded = true))
      win.webContents.on('paint', (_event, _dirty, frame) => {
        if (loaded) resolveImage(frame)
      })
    })
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    const shot = await painted
    // Écran à forte densité : l'image est plus grande que demandé, on la ramène à 1024.
    const image =
      shot.getSize().width === SIZE
        ? shot
        : shot.resize({ width: SIZE, height: SIZE, quality: 'best' })
    const corner = image.toBitmap().subarray(0, 4) // pixel (0, 0), BGRA
    if (corner[3] !== 0) throw new Error("Le coin de l'icône devrait être transparent.")
    writeFileSync(join(root, 'build', 'icon.png'), image.toPNG())
    console.log(`build/icon.png : ${image.getSize().width} × ${image.getSize().height}`)
    mkdirSync(join(root, 'build', 'icons'), { recursive: true })
    for (const size of LINUX_SIZES) {
      const small = image.resize({ width: size, height: size, quality: 'best' })
      writeFileSync(join(root, 'build', 'icons', `${size}x${size}.png`), small.toPNG())
    }
    console.log(`build/icons/ : ${LINUX_SIZES.map((s) => `${s}x${s}`).join(', ')}`)
    win.destroy()
    app.exit(0)
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
