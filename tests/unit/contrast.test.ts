import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Contrastes WCAG 2.1 (AA) de chaque thème, lus directement dans les feuilles de style :
// un thème modifié à la main ne peut plus devenir illisible sans qu'un test l'attrape.

const THEMES_CSS = readFileSync('src/renderer/src/design-system/themes.css', 'utf8')
const FOCUS_CSS = readFileSync('src/renderer/src/features/focus/focus.css', 'utf8')

type Tokens = Record<string, string>

/** Variables `--color-*` déclarées dans le bloc dont le sélecteur est exactement `selector`. */
function block(css: string, selector: string): Tokens {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`Sélecteur introuvable : ${selector}`)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  const tokens: Tokens = {}
  for (const m of body.matchAll(/(--color-[a-z-]+):\s*([^;]+);/g)) tokens[m[1]!] = m[2]!.trim()
  return tokens
}

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) throw new Error(`Couleur non hexadécimale : ${hex}`)
  const n = parseInt(m[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const LIGHT = block(THEMES_CSS, ":root,\n:root[data-theme='light']")
const DARK = block(THEMES_CSS, ":root[data-theme='dark']")

/** Un thème complet : les variables non redéfinies viennent du thème de base. */
const themes: Record<string, Tokens> = {
  clair: LIGHT,
  sombre: DARK,
  'page papier': {
    ...LIGHT,
    ...block(THEMES_CSS, ".workspace:not([data-focus-bg]) [data-editor-theme='paper']")
  },
  'page sépia': {
    ...LIGHT,
    ...block(THEMES_CSS, ".workspace:not([data-focus-bg]) [data-editor-theme='sepia']")
  },
  'contraste renforcé (clair)': {
    ...LIGHT,
    ...block(THEMES_CSS, ":root[data-contrast='high'][data-theme='light']")
  },
  'contraste renforcé (sombre)': {
    ...DARK,
    ...block(THEMES_CSS, ":root[data-contrast='high'][data-theme='dark']")
  },
  'fond sans distraction sépia': {
    ...LIGHT,
    ...block(FOCUS_CSS, ".workspace[data-focus-bg='sepia']")
  },
  'fond sans distraction ardoise': {
    ...DARK,
    ...block(FOCUS_CSS, ".workspace[data-focus-bg='slate']")
  }
}

/** Texte lu sur les fonds de l'application : 4,5:1 (AA, texte normal). */
const TEXT_PAIRS: [string, string][] = [
  ['--color-text', '--color-bg'],
  ['--color-text', '--color-surface'],
  ['--color-text-muted', '--color-bg'],
  ['--color-text-muted', '--color-surface'],
  ['--color-text-faint', '--color-bg'],
  ['--color-text-faint', '--color-surface'],
  ['--color-accent', '--color-bg'],
  ['--color-accent', '--color-surface'],
  ['--color-on-accent', '--color-accent'],
  ['--color-danger', '--color-bg'],
  ['--color-danger', '--color-surface'],
  ['--color-success', '--color-bg'],
  ['--color-grammar', '--color-bg'],
  ['--color-style', '--color-bg']
]

describe('contrastes des thèmes (WCAG AA)', () => {
  for (const [name, tokens] of Object.entries(themes)) {
    describe(name, () => {
      for (const [fg, bg] of TEXT_PAIRS) {
        it(`${fg} sur ${bg} ≥ 4,5:1`, () => {
          const f = tokens[fg]
          const b = tokens[bg]
          if (!f || !b) throw new Error(`variable manquante : ${fg} ou ${bg}`)
          expect(ratio(f, b), `${f} sur ${b}`).toBeGreaterThanOrEqual(4.5)
        })
      }
      it('l’anneau de focus ≥ 3:1 sur le fond (composant d’interface)', () => {
        expect(ratio(tokens['--color-focus']!, tokens['--color-bg']!)).toBeGreaterThanOrEqual(3)
      })
    })
  }
})
