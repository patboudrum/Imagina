import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createContext, runInContext, type Context } from 'node:vm'
import { SPELLING_RULE_ID, dictionaryTokens, type GrammarIssue } from '@shared/grammar'
import { prepareText } from './text-prep'

/**
 * Moteur Grammalecte (v2.3.0, GPL-3.0, voir `vendor/grammalecte/`).
 *
 * Les fichiers de Grammalecte sont des scripts « objectifiés » conçus pour être chargés
 * les uns après les autres dans un même espace global (`importScripts` dans le worker de
 * l'extension officielle). On reproduit exactement ce chargement dans un contexte `vm`
 * isolé : le moteur n'a accès ni à `process`, ni à `require`, ni au système de fichiers
 * (les données sont lues ici, puis fournies au moteur).
 *
 * Ce module n'a aucune dépendance à Electron : il est testable seul, et exécuté dans un
 * `worker_thread` en production (voir `worker.ts`) pour ne jamais ralentir la frappe.
 */

/** Ordre de chargement identique à celui de `gce_worker.js` de l'extension officielle. */
const SCRIPTS = [
  'graphspell/helpers.js',
  'graphspell/str_transform.js',
  'graphspell/char_player.js',
  'graphspell/lexgraph_fr.js',
  'graphspell/ibdawg.js',
  'graphspell/spellchecker.js',
  'text.js',
  'graphspell/tokenizer.js',
  'graphspell/dawg.js',
  'fr/conj.js',
  'fr/mfsp.js',
  'fr/phonet.js',
  'fr/cregex.js',
  'fr/gc_options.js',
  'fr/gc_functions.js',
  'fr/gc_rules.js',
  'fr/gc_rules_graph.js',
  'fr/gc_engine.js'
] as const

const MAIN_DICTIONARY = 'fr-allvars.json'

/** Étiquettes morphologiques attribuées aux mots du dictionnaire personnel. */
const TAG_PROPER_NOUN = ':MP:e:i'
const TAG_COMMON_NOUN = ':N:e:i'

// ── Types minimaux de l'API de Grammalecte utilisée ici ──────────────────────

interface RawGrammarError {
  nStart: number
  nEnd: number
  sRuleId: string
  sType: string
  sMessage: string
  aSuggestions?: string[]
  URL?: string
}

interface RawSpellError {
  nStart: number
  nEnd: number
  sValue: string
}

interface RawSpellChecker {
  parseParagraph(text: string): RawSpellError[]
  suggest(word: string): Iterable<string[]>
  setPersonalDictionary(dictionary: unknown): void
  activatePersonalDictionary(): void
  deactivatePersonalDictionary(): void
}

interface RawGcEngine {
  version: string
  load(context: string, colorType: string, path: string): void
  parse(text: string, country: string, debug: boolean): RawGrammarError[]
  getSpellChecker(): RawSpellChecker
  resetIgnoreRules(): void
  ignoreRule(ruleId: string): void
  setOption(name: string, value: boolean): void
  resetOptions(): void
  getOptions(): Map<string, boolean>
  getDefaultOptions(): Map<string, boolean>
}

interface RawHelpers {
  loadFile: (path: string) => string | null
}

interface RawModule {
  init(json: string | null): void
}

interface RawDawg {
  createBinaryJSON(): unknown
}

export interface EngineOptions {
  /** Dossier `vendor/grammalecte` (ou sa copie empaquetée). */
  vendorDir: string
}

/** Variante régionale transmise au moteur (n'influence que quelques règles). */
const COUNTRY = 'FR'

export class GrammalecteEngine {
  readonly version: string

  private readonly gc: RawGcEngine
  private readonly spell: RawSpellChecker
  private readonly context: Context
  private ignoredRules = new Set<string>()

  private constructor(context: Context, gc: RawGcEngine) {
    this.context = context
    this.gc = gc
    this.spell = gc.getSpellChecker()
    this.version = gc.version
  }

  /** Charge le moteur (coût : quelques centaines de millisecondes, une seule fois). */
  static load(options: EngineOptions): GrammalecteEngine {
    const dir = options.vendorDir
    const sandbox: Record<string, unknown> = { console: quietConsole() }
    const context = createContext(sandbox, { name: 'grammalecte' })
    // Dans un worker web, `self` désigne la portée globale.
    runInContext('var self = globalThis;', context)

    for (const script of SCRIPTS) {
      const path = join(dir, script)
      runInContext(readFileSync(path, 'utf8'), context, { filename: path })
    }

    // Le moteur lit ses données avec `helpers.loadFile` (requête synchrone dans un worker web).
    // On la remplace par une lecture de fichier effectuée ici, hors du contexte.
    const helpers = runInContext('helpers', context) as RawHelpers
    helpers.loadFile = (path: string): string => readFileSync(path, 'utf8')

    const data = (name: string): string => readFileSync(join(dir, 'fr', name), 'utf8')
    ;(runInContext('conj', context) as RawModule).init(data('conj_data.json'))
    ;(runInContext('phonet', context) as RawModule).init(data('phonet_data.json'))
    ;(runInContext('mfsp', context) as RawModule).init(data('mfsp_data.json'))

    const gc = runInContext('gc_engine', context) as RawGcEngine
    gc.load('JavaScript', 'aHSL', join(dir, 'graphspell', '_dictionaries'))
    // Le dictionnaire principal est obligatoire : sans lui, le correcteur serait muet.
    const spell = gc.getSpellChecker()
    if (!spell || typeof spell.parseParagraph !== 'function') {
      throw new Error(`Dictionnaire principal introuvable : ${MAIN_DICTIONARY}`)
    }
    return new GrammalecteEngine(context, gc)
  }

  /** Vérifie un paragraphe : remarques de grammaire puis d'orthographe, triées par position. */
  check(original: string): GrammarIssue[] {
    if (original.trim() === '') return []
    const prepared = prepareText(original)
    const text = prepared.text
    const issues: GrammarIssue[] = []

    for (const error of this.gc.parse(text, COUNTRY, false)) {
      const issue = this.toIssue(original, prepared, error.nStart, error.nEnd, {
        kind: 'grammar',
        ruleId: String(error.sRuleId),
        category: String(error.sType ?? ''),
        message: String(error.sMessage ?? ''),
        suggestions: Array.isArray(error.aSuggestions) ? error.aSuggestions.map(String) : [],
        url: typeof error.URL === 'string' ? error.URL : ''
      })
      if (issue) issues.push(issue)
    }

    for (const error of this.spell.parseParagraph(text)) {
      const issue = this.toIssue(original, prepared, error.nStart, error.nEnd, {
        kind: 'spelling',
        ruleId: SPELLING_RULE_ID,
        category: '',
        message: '',
        suggestions: [],
        url: ''
      })
      if (issue) issues.push(issue)
    }

    // Une faute d'orthographe n'est pas doublée par une remarque de grammaire sur le même mot.
    const filtered = issues.filter(
      (a) =>
        !this.ignoredRules.has(a.ruleId) &&
        (a.kind === 'grammar' ||
          !issues.some((b) => b.kind === 'grammar' && b.start === a.start && b.end === a.end))
    )
    return filtered.sort((a, b) => a.start - b.start || a.end - b.end)
  }

  /** Suggestions d'orthographe pour un mot (les plus probables d'abord). */
  suggest(word: string, limit = 8): string[] {
    const result: string[] = []
    const seen = new Set<string>()
    try {
      for (const block of this.spell.suggest(word)) {
        for (const suggestion of block) {
          if (!seen.has(suggestion)) {
            seen.add(suggestion)
            result.push(String(suggestion))
          }
        }
        if (result.length >= limit) break
      }
    } catch {
      /* un mot étrange ne doit jamais faire échouer la demande */
    }
    return result.slice(0, limit)
  }

  /**
   * Remplace le dictionnaire personnel. Les expressions sont découpées en mots ; un mot
   * qui commence par une majuscule est traité comme un nom propre.
   */
  setPersonalWords(entries: readonly string[]): number {
    const words = new Set<string>()
    for (const entry of entries) for (const token of dictionaryTokens(entry)) words.add(token)

    if (words.size === 0) {
      this.spell.deactivatePersonalDictionary()
      return 0
    }
    const lines = [...words].map((word) => {
      const first = word.charAt(0)
      const tag = first !== first.toLowerCase() ? TAG_PROPER_NOUN : TAG_COMMON_NOUN
      return [word, word, tag]
    })
    const Dawg = runInContext('DAWG', this.context) as new (
      entries: string[][],
      stemming: string,
      lang: string,
      langName: string,
      name: string,
      description: string
    ) => RawDawg
    const dawg = new Dawg(lines, 'S', 'fr', 'Français', 'Dictionnaire personnel', 'IMAGINA')
    this.spell.setPersonalDictionary(dawg.createBinaryJSON())
    this.spell.activatePersonalDictionary()
    return words.size
  }

  /**
   * Remplace l'ensemble des règles ignorées. Le moteur ne consulte cette liste que pour
   * ses règles à expressions régulières (pas pour ses règles « graphe ») : les résultats
   * sont donc aussi filtrés ici.
   */
  setIgnoredRules(ruleIds: readonly string[]): void {
    this.ignoredRules = new Set(ruleIds)
    this.gc.resetIgnoreRules()
    for (const id of ruleIds) this.gc.ignoreRule(id)
  }

  /**
   * Remplace les réglages de catégories : tout revient aux valeurs par défaut de Grammalecte,
   * puis les exceptions données sont appliquées.
   */
  setOptions(overrides: Readonly<Record<string, boolean>>): void {
    this.gc.resetOptions()
    for (const [name, value] of Object.entries(overrides)) this.gc.setOption(name, value)
  }

  /** Valeurs par défaut du moteur (sert à vérifier `GRAMMAR_OPTIONS`). */
  defaultOptions(): Record<string, boolean> {
    return Object.fromEntries([...this.gc.getDefaultOptions()].map(([k, v]) => [k, Boolean(v)]))
  }

  private toIssue(
    original: string,
    prepared: ReturnType<typeof prepareText>,
    rawStart: number,
    rawEnd: number,
    fields: Omit<GrammarIssue, 'start' | 'end' | 'text'>
  ): GrammarIssue | null {
    const start = prepared.toOriginalStart(rawStart)
    const end = prepared.toOriginalEnd(rawEnd)
    if (!(end > start) || end > original.length) return null
    return { ...fields, start, end, text: original.slice(start, end) }
  }
}

/** Le moteur écrit parfois dans la console : on ne garde que les erreurs. */
function quietConsole(): Pick<Console, 'log' | 'error' | 'warn' | 'info' | 'debug'> {
  const noop = (): void => undefined
  return {
    log: noop,
    info: noop,
    debug: noop,
    warn: noop,
    error: (...args) => console.error('[grammalecte]', ...args)
  }
}
