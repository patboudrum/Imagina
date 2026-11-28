/**
 * Raccourcis clavier : représentation canonique, lecture d'un événement, validation, résolution.
 *
 * Une combinaison s'écrit `Mod+Alt+Shift+Touche` (modificateurs dans cet ordre, `Mod` = Ctrl, ou ⌘ sur Mac).
 * Aucune dépendance à React ni au DOM hors le type d'événement : entièrement testable.
 */

/** Identifiants des actions qui peuvent recevoir un raccourci (la plupart sont des ids de commandes). */
export const SHORTCUT_IDS = [
  'palette',
  'search-project',
  'search-next',
  'search-previous',
  'toggle-focus-mode',
  'goto-cartable',
  'goto-monde',
  'goto-recherche',
  'goto-statistiques',
  'goto-export',
  'goto-parametres',
  'toggle-inspector',
  'toggle-theme',
  'toggle-reference',
  'add-scene',
  'add-chapter',
  'take-snapshot',
  'backup-now',
  'next-grammar-issue',
  'previous-grammar-issue',
  'export-open',
  'ai-rephrase',
  'ai-describe'
] as const

export type ShortcutId = (typeof SHORTCUT_IDS)[number]

/** Raccourcis proposés d'office (voir la section Paramètres › Raccourcis pour les modifier). */
export const DEFAULT_SHORTCUTS: Readonly<Record<ShortcutId, readonly string[]>> = {
  palette: ['Mod+K', 'Mod+P'],
  'search-project': ['Mod+Shift+F'],
  'search-next': ['F3'],
  'search-previous': ['Shift+F3'],
  'toggle-focus-mode': ['F11'],
  'goto-cartable': ['Mod+1'],
  'goto-monde': ['Mod+2'],
  'goto-recherche': ['Mod+3'],
  'goto-statistiques': ['Mod+4'],
  'goto-export': ['Mod+5'],
  'goto-parametres': ['Mod+,'],
  'toggle-inspector': ['Alt+I'],
  'toggle-theme': [],
  'toggle-reference': ['Alt+R'],
  'add-scene': ['Alt+N'],
  'add-chapter': ['Alt+Shift+N'],
  'take-snapshot': ['Alt+S'],
  'backup-now': ['Mod+Shift+S'],
  'next-grammar-issue': ['Alt+ArrowDown'],
  'previous-grammar-issue': ['Alt+ArrowUp'],
  'export-open': ['Mod+E'],
  'ai-rephrase': ['Alt+Shift+R'],
  'ai-describe': ['Alt+Shift+D']
}

export function isShortcutId(value: unknown): value is ShortcutId {
  return typeof value === 'string' && (SHORTCUT_IDS as readonly string[]).includes(value)
}

/** Nombre maximal de raccourcis par action. */
export const MAX_BINDINGS = 3

const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const
const PUNCTUATION = [',', '.', '/'] as const

/** Touches utilisables : lettres, chiffres, F1–F12, flèches, `,` `.` `/`. */
export function isAllowedKey(key: string): boolean {
  return (
    /^[A-Z0-9]$/.test(key) ||
    /^F([1-9]|1[0-2])$/.test(key) ||
    (ARROWS as readonly string[]).includes(key) ||
    (PUNCTUATION as readonly string[]).includes(key)
  )
}

interface Parsed {
  mod: boolean
  alt: boolean
  shift: boolean
  key: string
}

/** Décompose une combinaison canonique ; null si elle est mal formée. */
export function parseCombo(combo: string): Parsed | null {
  const parts = combo.split('+')
  // Le séparateur « + » n'est pas une touche autorisée : la touche est toujours le dernier segment.
  const key = parts.pop() ?? ''
  if (!isAllowedKey(key)) return null
  const order = ['Mod', 'Alt', 'Shift']
  let last = -1
  const seen = new Set<string>()
  for (const part of parts) {
    const at = order.indexOf(part)
    if (at <= last || seen.has(part)) return null
    seen.add(part)
    last = at
  }
  return { mod: seen.has('Mod'), alt: seen.has('Alt'), shift: seen.has('Shift'), key }
}

/** Combinaisons réservées : le texte, la sélection et la fenêtre en ont besoin. */
const RESERVED = new Set([
  'Mod+A',
  'Mod+C',
  'Mod+V',
  'Mod+X',
  'Mod+Z',
  'Mod+Y',
  'Mod+B',
  'Mod+I',
  'Mod+U',
  'Mod+Shift+Z',
  'Mod+Shift+V',
  // Mises en forme de l'éditeur : citation, listes à puces et numérotée.
  'Mod+Shift+B',
  'Mod+Shift+7',
  'Mod+Shift+8',
  'Mod+W',
  'Mod+Q'
])

export type ComboProblem = 'malformed' | 'needs-modifier' | 'altgr' | 'reserved'

/** Une combinaison est utilisable si elle a un modificateur (ou est une touche F), sans clash avec AltGr ni le texte. */
export function comboProblem(combo: string): ComboProblem | null {
  const p = parseCombo(combo)
  if (!p) return 'malformed'
  // Ctrl + Alt = AltGr sous Windows : cette combinaison tape des caractères.
  if (p.mod && p.alt) return 'altgr'
  if (RESERVED.has(combo)) return 'reserved'
  const isFunctionKey = /^F\d+$/.test(p.key)
  if (!p.mod && !p.alt && !isFunctionKey) return 'needs-modifier'
  return null
}

/** Combinaison canonique d'un événement clavier ; null pour un modificateur seul ou une touche non gérée. */
export function eventToCombo(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>
): string | null {
  const mod = e.ctrlKey || e.metaKey
  // AltGr (Ctrl + Alt) : jamais un raccourci.
  if (e.ctrlKey && e.altKey) return null
  let key: string | null = null
  const digit = /^Digit(\d)$/.exec(e.code)
  if (digit) {
    // Par position physique : sur un clavier AZERTY, « Ctrl+& » est le chiffre 1.
    key = digit[1] as string
  } else if (/^F([1-9]|1[0-2])$/.test(e.key) || (ARROWS as readonly string[]).includes(e.key)) {
    key = e.key
  } else if ((PUNCTUATION as readonly string[]).includes(e.key)) {
    key = e.key
  } else if (e.key.length === 1) {
    const upper = e.key.toUpperCase()
    if (/^[A-Z]$/.test(upper)) key = upper
    else {
      // Disposition non latine : la lettre est repérée par sa position.
      const physical = /^Key([A-Z])$/.exec(e.code)
      if (physical) key = physical[1] as string
    }
  }
  if (key === null || !isAllowedKey(key)) return null
  return [mod ? 'Mod' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', key]
    .filter(Boolean)
    .join('+')
}

const KEY_LABELS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→'
}

/** Affichage français : `Mod+Shift+F` → `Ctrl+Maj+F`. */
export function formatCombo(combo: string): string {
  const p = parseCombo(combo)
  if (!p) return combo
  return [p.mod ? 'Ctrl' : '', p.alt ? 'Alt' : '', p.shift ? 'Maj' : '', KEY_LABELS[p.key] ?? p.key]
    .filter(Boolean)
    .join('+')
}

/** Raccourcis effectifs : les défauts, remplacés action par action par ceux de l'utilisateur. */
export type Bindings = Readonly<Record<ShortcutId, readonly string[]>>
export type Overrides = Partial<Record<ShortcutId, string[]>>

export function resolveBindings(overrides: Overrides): Bindings {
  const result = {} as Record<ShortcutId, readonly string[]>
  for (const id of SHORTCUT_IDS) result[id] = overrides[id] ?? DEFAULT_SHORTCUTS[id]
  return result
}

/** Action qui utilise déjà cette combinaison (hors `except`), ou null. */
export function findConflict(
  bindings: Bindings,
  combo: string,
  except?: ShortcutId
): ShortcutId | null {
  for (const id of SHORTCUT_IDS) {
    if (id !== except && bindings[id].includes(combo)) return id
  }
  return null
}

/** Action déclenchée par cette combinaison, ou null. */
export function actionFor(bindings: Bindings, combo: string): ShortcutId | null {
  return findConflict(bindings, combo)
}

/**
 * Valide des raccourcis lus du stockage local : identifiants connus, combinaisons valides,
 * sans doublon ni conflit entre actions (la première action rencontrée garde la combinaison).
 */
export function sanitizeOverrides(raw: unknown): Overrides {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const source = raw as Record<string, unknown>
  const result: Overrides = {}
  for (const id of SHORTCUT_IDS) {
    const list = source[id]
    if (!Array.isArray(list)) continue
    const clean: string[] = []
    for (const combo of list) {
      if (typeof combo === 'string' && comboProblem(combo) === null && !clean.includes(combo)) {
        clean.push(combo)
      }
    }
    result[id] = clean.slice(0, MAX_BINDINGS)
  }
  // Conflits : on retire d'une action la combinaison déjà prise par une action précédente.
  const taken = new Map<string, ShortcutId>()
  const bindings = resolveBindings(result)
  for (const id of SHORTCUT_IDS) {
    for (const combo of bindings[id]) if (!taken.has(combo)) taken.set(combo, id)
  }
  for (const id of SHORTCUT_IDS) {
    const effective = bindings[id]
    const kept = effective.filter((combo) => taken.get(combo) === id)
    if (kept.length !== effective.length) result[id] = kept
  }
  return result
}
