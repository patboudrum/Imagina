/** Correction française : types partagés entre le processus principal et l'interface. */

export type IssueKind = 'spelling' | 'grammar'

/** Identifiant des remarques d'orthographe (qui n'ont pas de règle de grammaire). */
export const SPELLING_RULE_ID = 'spelling'

/** Une remarque du correcteur, positionnée dans le texte du paragraphe vérifié (unités UTF-16). */
export interface GrammarIssue {
  kind: IssueKind
  /** Début (inclus) et fin (exclue) dans le texte envoyé. */
  start: number
  end: number
  /** Texte signalé (`text.slice(start, end)`). */
  text: string
  /** Identifiant de la règle (`SPELLING_RULE_ID` pour l'orthographe). */
  ruleId: string
  /** Catégorie d'option du correcteur (typographie, accord, conjugaison…), vide pour l'orthographe. */
  category: string
  message: string
  /** Remplacements proposés (pour l'orthographe, demandés à part : voir `suggest`). */
  suggestions: string[]
  /** Page d'explication, si le correcteur en fournit une. */
  url: string
}

/** Un paragraphe à vérifier. `key` est renvoyé tel quel pour associer le résultat. */
export interface CheckItem {
  key: string
  text: string
}

export interface CheckedItem {
  key: string
  issues: GrammarIssue[]
}

/** Entrée du dictionnaire personnel d'un projet. */
export interface DictionaryWord {
  id: number
  word: string
  /** `user` : ajouté par l'auteur ; `world` : alimenté par la section Monde (phase 6). */
  source: 'user' | 'world'
  createdAt: string
}

/** Une règle de grammaire ignorée pour le projet. */
export interface IgnoredRule {
  ruleId: string
  createdAt: string
}

/** Catégories de contrôle de Grammalecte que l'auteur peut activer ou couper. */
export interface GrammarOptionInfo {
  id: string
  group: 'typography' | 'capitals' | 'punctuation' | 'words' | 'grammar' | 'style'
  /** Valeur par défaut de Grammalecte (vérifiée par un test contre le moteur). */
  default: boolean
}

export const GRAMMAR_OPTIONS: readonly GrammarOptionInfo[] = [
  { id: 'typo', group: 'typography', default: true },
  { id: 'apos', group: 'typography', default: true },
  { id: 'eepi', group: 'typography', default: true },
  { id: 'esp', group: 'typography', default: false },
  { id: 'tab', group: 'typography', default: false },
  { id: 'nbsp', group: 'typography', default: false },
  { id: 'num', group: 'typography', default: true },
  { id: 'unit', group: 'typography', default: false },
  { id: 'nf', group: 'typography', default: true },
  { id: 'chim', group: 'typography', default: true },
  { id: 'liga', group: 'typography', default: false },
  { id: 'maj', group: 'capitals', default: true },
  { id: 'minis', group: 'capitals', default: true },
  { id: 'virg', group: 'punctuation', default: true },
  { id: 'poncfin', group: 'punctuation', default: false },
  { id: 'tu', group: 'words', default: true },
  { id: 'mc', group: 'words', default: false },
  { id: 'mapos', group: 'words', default: false },
  { id: 'ocr', group: 'words', default: false },
  { id: 'conf', group: 'grammar', default: true },
  { id: 'loc', group: 'grammar', default: true },
  { id: 'gn', group: 'grammar', default: true },
  { id: 'conj', group: 'grammar', default: true },
  { id: 'infi', group: 'grammar', default: true },
  { id: 'imp', group: 'grammar', default: true },
  { id: 'inte', group: 'grammar', default: true },
  { id: 'ppas', group: 'grammar', default: true },
  { id: 'vmode', group: 'grammar', default: true },
  { id: 'date', group: 'grammar', default: true },
  { id: 'bs', group: 'style', default: true },
  { id: 'pleo', group: 'style', default: true },
  { id: 'eleu', group: 'style', default: true },
  { id: 'neg', group: 'style', default: false },
  { id: 'redon1', group: 'style', default: false },
  { id: 'redon2', group: 'style', default: false }
]

const OPTION_BY_ID = new Map(GRAMMAR_OPTIONS.map((o) => [o.id, o]))

/**
 * Ne garde que les réglages valides qui diffèrent de la valeur par défaut. Les entrées
 * inconnues ou mal typées sont ignorées (un projet ancien ou modifié à la main ne casse rien).
 */
export function sanitizeGrammarOptions(raw: unknown): Record<string, boolean> {
  const result: Record<string, boolean> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return result
  for (const [id, value] of Object.entries(raw)) {
    const info = OPTION_BY_ID.get(id)
    if (info && typeof value === 'boolean' && value !== info.default) result[id] = value
  }
  return result
}

/** Valeur effective d'une option pour les réglages d'un projet. */
export function effectiveOption(overrides: Record<string, boolean>, id: string): boolean {
  return overrides[id] ?? OPTION_BY_ID.get(id)?.default ?? false
}

export type GrammarEngineStatus = 'idle' | 'loading' | 'ready' | 'failed'

/** État de la correction pour le projet ouvert. */
export interface GrammarState {
  /** Réglage du projet (la correction est active si ce réglage ET le réglage global le sont). */
  projectEnabled: boolean
  status: GrammarEngineStatus
  /**
   * Incrémenté à chaque changement qui invalide les résultats déjà obtenus
   * (dictionnaire, règles ignorées, moteur redémarré).
   */
  epoch: number
  words: DictionaryWord[]
  ignoredRules: IgnoredRule[]
  /** Catégories dont le réglage diffère de la valeur par défaut. */
  options: Record<string, boolean>
}

/** Contrainte de taille : au-delà, le paragraphe n'est pas vérifié (protège le moteur). */
export const MAX_CHECK_TEXT_LENGTH = 20_000
export const MAX_CHECK_ITEMS = 200
export const MAX_DICTIONARY_WORD_LENGTH = 100
export const MAX_DICTIONARY_WORDS = 20_000

/** Mots d'une saisie : séparés par des espaces, sans caractère de contrôle. */
export function normalizeDictionaryWord(raw: string): string {
  return (
    raw
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/**
 * Mots simples à inscrire dans le dictionnaire du moteur pour une entrée de l'auteur :
 * une expression (« Anne de Bretagne ») donne chacun de ses mots. Les apostrophes
 * et les tirets font partie du mot (« Jean-Pierre »).
 */
export function dictionaryTokens(entry: string): string[] {
  const tokens = new Set<string>()
  for (const part of normalizeDictionaryWord(entry).split(' ')) {
    // Retire la ponctuation de bord, garde le tiret et l'apostrophe internes.
    const word = part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    if (word.length > 0 && /[\p{L}]/u.test(word)) tokens.add(word.normalize('NFC'))
  }
  return [...tokens]
}
