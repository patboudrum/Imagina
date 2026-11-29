// @vitest-environment node
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'
import { resolveGrammarVendorDir } from '../../src/main/grammar/vendor-dir'
import { registerTmpCleanup, tmpDir } from './data/helpers'

registerTmpCleanup()

const root = resolve(__dirname, '..', '..')
const read = (file: string): string => readFileSync(join(root, file), 'utf8')

interface ExtraResource {
  from: string
  to: string
  filter?: string[]
}
interface BuilderConfig {
  appId: string
  productName: string
  files: string[]
  publish: unknown
  extraResources: ExtraResource[]
  nsis: { license: string }
  linux: {
    target: { target: string }[]
    maintainer?: string
    vendor?: string
    executableName?: string
    syncDesktopName?: boolean
    desktop?: { entry?: Record<string, string> }
  }
  win: { target: { target: string }[] }
}
const config = load(read('electron-builder.yml')) as BuilderConfig

describe('empaquetage (electron-builder.yml)', () => {
  it('nomme l’application et ne publie ni ne met à jour rien', () => {
    expect(config.productName).toBe('IMAGINA')
    expect(config.appId).toMatch(/^[a-z0-9.-]+\.imagina$/)
    expect(config.publish).toBeNull()
  })

  it('construit l’installeur Windows (NSIS) et les paquets Linux (AppImage, RPM)', () => {
    expect(config.win.target.map((t) => t.target)).toEqual(['nsis'])
    expect(config.linux.target.map((t) => t.target)).toEqual(['AppImage', 'rpm'])
  })

  // Régression : sans mainteneur avec adresse, fpm refuse de fabriquer le RPM (l'AppImage, elle,
  // est construite avant l'échec) : « Please specify author 'email' ».
  it('donne au RPM un mainteneur avec une adresse (exigé par fpm)', () => {
    expect(config.linux.maintainer).toMatch(/^.+ <[^<>@ ]+@[^<>@ ]+>$/)
    expect(config.linux.vendor).toBeTruthy()
  })

  // Régression : l'icône de la barre des tâches (KDE, Wayland) n'apparaissait pas : l'identifiant
  // d'application d'Electron (desktopName) ne correspondait pas au fichier .desktop installé.
  it('relie la fenêtre à son fichier .desktop (icône de la barre des tâches)', () => {
    const pkg = JSON.parse(read('package.json')) as { desktopName?: string }
    expect(pkg.desktopName).toBe(`${config.linux.executableName}.desktop`)
    expect(config.linux.syncDesktopName).toBe(true)
    // Forcer une autre valeur ici rouvrirait le défaut : StartupWMClass doit suivre desktopName.
    expect(config.linux.desktop?.entry?.['StartupWMClass']).toBeUndefined()
  })

  it('n’embarque que le code compilé (out/) : l’interface est déjà dans le renderer', () => {
    expect(config.files).toContain('out/**/*')
    expect(config.files.some((f) => f.startsWith('node_modules'))).toBe(false)
  })

  it('n’a aucune dépendance d’exécution : sinon electron-builder copierait node_modules', () => {
    const pkg = JSON.parse(read('package.json')) as Record<string, unknown>
    expect(pkg['dependencies']).toBeUndefined()
  })

  it('copie Grammalecte là où le code l’attend (resources/grammalecte)', () => {
    const grammalecte = config.extraResources.find((r) => r.from === 'vendor/grammalecte')
    expect(grammalecte).toBeDefined()
    // Reproduit l'application empaquetée : <ressources>/<to>/fr/gc_engine.js
    const resources = tmpDir()
    const target = join(resources, grammalecte!.to)
    mkdirSync(join(target, 'fr'), { recursive: true })
    writeFileSync(join(target, 'fr', 'gc_engine.js'), '')
    expect(
      resolveGrammarVendorDir({
        startDir: tmpDir(),
        resourcesPath: resources,
        isPackaged: true
      })
    ).toBe(target)
    // Et la source existe bien dans le dépôt.
    expect(existsSync(join(root, 'vendor', 'grammalecte', 'fr', 'gc_engine.js'))).toBe(true)
  })

  it('fournit la licence et les notices avec l’application', () => {
    for (const entry of config.extraResources) {
      expect(existsSync(join(root, entry.from)), `source absente : ${entry.from}`).toBe(true)
    }
    const files = config.extraResources.flatMap((r) => r.filter ?? [])
    expect(files).toEqual(expect.arrayContaining(['LICENSE', 'THIRD-PARTY-NOTICES.md']))
    expect(config.extraResources.some((r) => r.from === 'licenses')).toBe(true)
    // L'installeur Windows affiche la licence ; le fichier existe et c'est la GPL v3.
    expect(existsSync(join(root, config.nsis.license))).toBe(true)
    expect(read(config.nsis.license)).toContain('GNU GENERAL PUBLIC LICENSE')
  })

  it('déclare la même licence que le fichier LICENSE', () => {
    const pkg = JSON.parse(read('package.json')) as { license: string }
    expect(pkg.license).toBe('GPL-3.0-or-later')
    expect(read('LICENSE')).toContain('Version 3, 29 June 2007')
  })

  // Régression : un RPM n'installant que le 1024 px donnait une icône introuvable par son nom dans
  // le thème hicolor (qui ne déclare rien au-delà de 512) : absente de la barre des tâches de KDE.
  it('fournit les icônes Linux aux tailles standard de hicolor (build/icons)', () => {
    for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
      const png = readFileSync(join(root, 'build', 'icons', `${size}x${size}.png`))
      expect(png.subarray(1, 4).toString()).toBe('PNG')
      expect(png.readUInt32BE(16)).toBe(size)
      expect(png.readUInt32BE(20)).toBe(size)
    }
  })

  it('fournit une icône PNG assez grande pour en tirer l’icône Windows (≥ 256 px)', () => {
    const png = readFileSync(join(root, 'build', 'icon.png'))
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    const width = png.readUInt32BE(16)
    const height = png.readUInt32BE(20)
    expect(width).toBe(height)
    expect(width).toBeGreaterThanOrEqual(512)
  })
})

// ── Publication d'une version (ADR-026) ──────────────────────────────────────────────────────────
interface WorkflowJob {
  needs?: string
  if?: string
  permissions?: Record<string, string>
  steps: { name?: string; uses?: string; run?: string }[]
}
interface Workflow {
  on: { push: { branches?: string[]; tags?: string[] } }
  permissions: Record<string, string>
  jobs: Record<string, WorkflowJob>
}
const workflow = load(read('.github/workflows/package.yml')) as Workflow

describe('publication d’une version', () => {
  const version = (JSON.parse(read('package.json')) as { version: string }).version

  it('a des notes de version pour la version courante (l’étiquette v<version> les exige)', () => {
    const notes = `docs/releases/v${version}.md`
    expect(existsSync(join(root, notes)), `notes absentes : ${notes}`).toBe(true)
    const text = read(notes)
    expect(text).toContain(`IMAGINA ${version}`)
    // Paquets non signés : les notes expliquent l'avertissement de Windows et la vérification.
    expect(text).toContain('Exécuter quand même')
    expect(text).toContain('SHA256SUMS.txt')
  })

  it('ne se déclenche que par une étiquette v*, après le succès des deux systèmes', () => {
    expect(workflow.on.push.tags).toContain('v*')
    const job = workflow.jobs['publication']!
    expect(job.needs).toBe('paquets')
    expect(job.if).toContain('refs/tags/v')
  })

  it('n’a le droit d’écrire dans le dépôt que dans le job de publication', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' })
    expect(workflow.jobs['paquets']!.permissions).toBeUndefined()
    expect(workflow.jobs['publication']!.permissions).toEqual({ contents: 'write' })
  })

  it('crée un BROUILLON (jamais une publication directe) et joint les sommes de contrôle', () => {
    const steps = workflow.jobs['publication']!.steps
    const create = steps.find((st) => st.run?.includes('gh release create'))
    expect(create).toBeDefined()
    expect(create!.run).toContain('--draft')
    expect(create!.run).toContain('--verify-tag')
    expect(steps.some((st) => st.run?.includes('SHA256SUMS.txt'))).toBe(true)
  })

  it('refuse une étiquette qui ne correspond pas à package.json ou sans notes', () => {
    const check = workflow.jobs['publication']!.steps.find((st) => st.run?.includes('package.json'))
    expect(check?.run).toContain('docs/releases/')
    expect(check?.run).toContain('exit 1')
  })
})
