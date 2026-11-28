// Génère licenses/npm-notices.txt : les avis de copyright et les licences des bibliothèques npm
// embarquées dans l'application (MIT, ISC, Apache-2.0 et OFL exigent de les reproduire).
//
// Usage : npm run notices   (à relancer quand une dépendance d'exécution change)
//
// On part des paquets réellement importés par le code ou chargés comme ressources (ROOTS), puis on
// suit leurs `dependencies` et `peerDependencies` installées. Les outils de développement
// (Vite, Vitest, ESLint, Playwright…) ne sont pas livrés : ils n'y figurent pas. Electron et
// Chromium ont leurs propres fichiers de licence, ajoutés par electron-builder à l'empaquetage.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT = join(root, 'licenses', 'npm-notices.txt')

/** Paquets importés par `src/` (voir les `import` du renderer) ou polices chargées par CSS. */
const ROOTS = [
  '@tiptap/core',
  '@tiptap/extension-placeholder',
  '@tiptap/react',
  '@tiptap/starter-kit',
  '@fontsource-variable/inter',
  '@fontsource-variable/literata',
  'i18next',
  'lucide-react',
  'pdfjs-dist',
  'react',
  'react-dom',
  'react-i18next',
  'zustand'
]

/** Dossier d'un paquet, en remontant les `node_modules` comme le fait Node. */
function findPackageDir(name, fromDir) {
  let dir = fromDir
  for (;;) {
    const candidate = join(dir, 'node_modules', name)
    if (existsSync(join(candidate, 'package.json'))) return candidate
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

/** Types et compilateur : demandés comme « peer » par certains paquets, mais jamais livrés. */
const NOT_SHIPPED = (name) =>
  name.startsWith('@types/') || name === 'typescript' || name === 'csstype'

const found = new Map() // « nom@version » → { name, version, license, dir }
function visit(name, fromDir) {
  if (NOT_SHIPPED(name)) return true
  const dir = findPackageDir(name, fromDir)
  if (!dir) return false
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const key = `${pkg.name}@${pkg.version}`
  if (found.has(key)) return true
  found.set(key, { name: pkg.name, version: pkg.version, license: pkg.license, pkg, dir })
  for (const dep of [
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {})
  ]) {
    visit(dep, dir)
  }
  return true
}

for (const name of ROOTS) {
  if (!visit(name, root)) {
    console.error(`Paquet introuvable : ${name} (lancer « npm ci » d'abord).`)
    process.exit(1)
  }
}

const LICENSE_FILE = /^(licen[sc]e|copying|notice)(\.[a-z]+)?$/i
const entries = [...found.values()].sort((a, b) =>
  a.name === b.name ? a.version.localeCompare(b.version) : a.name.localeCompare(b.name)
)

const parts = [
  'IMAGINA – licences des bibliothèques npm embarquées',
  '====================================================',
  '',
  'Fichier généré par « npm run notices » (scripts/gen-notices.mjs) : ne pas modifier à la main.',
  `${entries.length} paquets. Le code d'IMAGINA lui-même est sous GPL-3.0-or-later (fichier LICENSE).`,
  'Grammalecte et son dictionnaire : voir THIRD-PARTY-NOTICES.md. Electron et Chromium : fichiers',
  'LICENSE.electron.txt et LICENSES.chromium.html fournis avec l’application empaquetée.',
  ''
]

const missing = []
for (const e of entries) {
  const files = readdirSync(e.dir).filter((f) => LICENSE_FILE.test(f))
  const author = typeof e.pkg.author === 'string' ? e.pkg.author : (e.pkg.author?.name ?? '')
  parts.push(
    '',
    '-'.repeat(79),
    `${e.name} ${e.version}`,
    `Licence : ${e.license ?? 'non déclarée'}`
  )
  if (e.pkg.homepage || e.pkg.repository) {
    const repo = typeof e.pkg.repository === 'string' ? e.pkg.repository : e.pkg.repository?.url
    parts.push(`Source : ${e.pkg.homepage ?? repo}`)
  }
  parts.push('-'.repeat(79), '')
  if (files.length === 0) {
    missing.push(`${e.name}@${e.version}`)
    parts.push(
      `(Aucun fichier de licence dans le paquet.) Licence déclarée : ${e.license ?? '?'}.` +
        (author ? ` Auteur : ${author}.` : '')
    )
    continue
  }
  for (const file of files) {
    parts.push(readFileSync(join(e.dir, file), 'utf8').replace(/\r\n/g, '\n').trimEnd(), '')
  }
}

writeFileSync(OUTPUT, parts.join('\n') + '\n', 'utf8')
console.log(`${entries.length} paquets → licenses/npm-notices.txt`)
if (missing.length > 0) {
  console.warn(`Sans fichier de licence (mention déclarée seulement) : ${missing.join(', ')}`)
}
const unknown = entries.filter((e) => !e.license).map((e) => e.name)
if (unknown.length > 0) console.warn(`Licence non déclarée : ${unknown.join(', ')}`)
