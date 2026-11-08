/**
 * Monde (phase 6) : types, modèles de fiche et logique pure partagés par le processus principal
 * et l'interface (détection des occurrences, filtres, normalisation).
 */

export const CATEGORY_KINDS = ['character', 'place', 'object', 'custom'] as const
export type CategoryKind = (typeof CATEGORY_KINDS)[number]

export function isCategoryKind(value: unknown): value is CategoryKind {
  return typeof value === 'string' && (CATEGORY_KINDS as readonly string[]).includes(value)
}

export const WORLD_LIMITS = {
  name: 120,
  alias: 120,
  maxAliases: 20,
  summary: 200,
  fieldText: 50_000,
  answerText: 50_000,
  notes: 200_000,
  customLabel: 100,
  customValue: 5_000,
  maxCustom: 50,
  timelineWhen: 100,
  timelineWhat: 2_000,
  maxTimeline: 200,
  categoryName: 60,
  maxCategories: 30,
  questionLabel: 300,
  maxQuestions: 100,
  maxEntities: 5_000,
  maxRelations: 20_000,
  relationLabel: 100,
  /** Taille maximale d'une image de fiche (octets). */
  imageBytes: 8 * 1024 * 1024
} as const

/** Longueur minimale d'un nom ou surnom pour être cherché dans le texte (évite « a », « y »…). */
export const MIN_DETECT_LENGTH = 2

// ───────────────────────── Modèles de fiche ─────────────────────────

/** Un champ de texte d'une fiche ; l'étiquette vient de `world.field.<key>` (i18n). */
export interface FieldDef {
  key: string
  /** Regroupement visuel : `world.group.<group>`. */
  group: 'description' | 'psychology' | 'details'
  /** Champ multiligne (sinon une seule ligne). */
  long: boolean
}

const DESCRIPTION: FieldDef[] = [{ key: 'description', group: 'description', long: true }]

/**
 * Champs de chaque type de catégorie. Le rôle (personnage), le type (lieu) ou l'importance
 * (objet) est le champ court `summary`, commun à toutes les fiches.
 */
export const FIELD_TEMPLATES: Record<CategoryKind, readonly FieldDef[]> = {
  character: [
    { key: 'age', group: 'details', long: false },
    { key: 'appearance', group: 'description', long: true },
    { key: 'description', group: 'description', long: true },
    { key: 'traits', group: 'psychology', long: true },
    { key: 'qualities', group: 'psychology', long: true },
    { key: 'flaws', group: 'psychology', long: true },
    { key: 'fears', group: 'psychology', long: true },
    { key: 'desires', group: 'psychology', long: true },
    { key: 'motivations', group: 'psychology', long: true },
    { key: 'innerConflicts', group: 'psychology', long: true },
    { key: 'arc', group: 'psychology', long: true }
  ],
  place: [
    { key: 'description', group: 'description', long: true },
    { key: 'atmosphere', group: 'description', long: true }
  ],
  object: [
    { key: 'description', group: 'description', long: true },
    { key: 'owner', group: 'details', long: false },
    { key: 'history', group: 'details', long: true }
  ],
  custom: DESCRIPTION
}

/** Clés de champ valides pour un type de catégorie. */
export function fieldKeys(kind: CategoryKind): Set<string> {
  return new Set(FIELD_TEMPLATES[kind].map((f) => f.key))
}

/** Rôles proposés pour un personnage (suggestions du champ « Rôle »). */
export const CHARACTER_ROLES = ['Protagoniste', 'Antagoniste', 'Secondaire', 'Figurant'] as const

export interface Question {
  id: string
  label: string
}

/** Catégories créées avec chaque projet (et à la migration d'un projet existant). */
export interface DefaultCategory {
  kind: Exclude<CategoryKind, 'custom'>
  name: string
  singular: string
  color: string
  questions: Question[]
}

/** Questionnaire de personnage proposé par défaut (modifiable projet par projet). */
export const DEFAULT_CHARACTER_QUESTIONS: readonly string[] = [
  'Comment s’est passée l’enfance de ce personnage ?',
  'Quelle est sa famille, et quels liens ce personnage entretient-il avec elle ?',
  'Quelles valeurs défend ce personnage ?',
  'Quel secret ce personnage cache-t-il ?',
  'Quelles sont ses habitudes et ses manies ?',
  'Quelle est sa façon de parler (vocabulaire, tics de langage, accent) ?',
  'De quoi ce personnage a-t-il peur ?',
  'Que désire ce personnage plus que tout ?',
  'Quel est son plus grand regret ?',
  'Qui sont ses amis, et qui sont ses ennemis ?',
  'Quel est son métier, et qu’en pense-t-il ?',
  'À quoi ressemble une journée ordinaire pour ce personnage ?'
]

export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  {
    kind: 'character',
    name: 'Personnages',
    singular: 'Personnage',
    color: '#b5683d',
    questions: DEFAULT_CHARACTER_QUESTIONS.map((label, i) => ({ id: `q${i + 1}`, label }))
  },
  { kind: 'place', name: 'Lieux', singular: 'Lieu', color: '#6b8fb5', questions: [] },
  { kind: 'object', name: 'Objets', singular: 'Objet', color: '#7a9e6b', questions: [] }
]

// ───────────────────────── Données ─────────────────────────

export interface WorldCategory {
  id: number
  kind: CategoryKind
  name: string
  singular: string
  color: string
  position: number
  questions: Question[]
}

export interface EntitySummary {
  id: number
  categoryId: number
  /** Lieu (ou élément) englobant, de la même catégorie. */
  parentId: number | null
  name: string
  aliases: string[]
  /** Rôle, type ou importance (champ court). */
  summary: string
  hasImage: boolean
  /** Chercher le nom et les surnoms dans le texte des scènes. */
  detect: boolean
  trashed: boolean
  /** Nombre de scènes (hors corbeille) où la fiche apparaît. */
  scenes: number
  updatedAt: string
}

export interface CustomField {
  label: string
  value: string
}

export interface TimelineEvent {
  when: string
  what: string
}

export interface EntityDetail extends EntitySummary {
  fields: Record<string, string>
  answers: Record<string, string>
  custom: CustomField[]
  timeline: TimelineEvent[]
  notes: string
}

export interface EntityRelation {
  id: number
  fromId: number
  toId: number
  label: string
}

export interface WorldSnapshot {
  categories: WorldCategory[]
  entities: EntitySummary[]
  relations: EntityRelation[]
}

/** Résultat d'une opération qui peut toucher toute la liste : l'état complet est renvoyé. */
export interface WorldChange extends WorldSnapshot {
  /** Fiche créée ou restaurée (à sélectionner). */
  focusId: number | null
}

export interface EntityPatch {
  name?: string
  aliases?: string[]
  summary?: string
  parentId?: number | null
  detect?: boolean
  fields?: Record<string, string>
  answers?: Record<string, string>
  custom?: CustomField[]
  timeline?: TimelineEvent[]
  notes?: string
}

export interface CategoryPatch {
  name?: string
  singular?: string
  color?: string
  questions?: Question[]
}

/** Où une fiche apparaît : une scène et le détail du décompte. */
export interface Occurrence {
  nodeId: number
  title: string
  /** Fil d'Ariane (parties / chapitres), vide à la racine. */
  path: string
  /** Liens explicites (mentions @). */
  linked: number
  /** Occurrences du nom ou d'un surnom dans le texte. */
  found: number
  /** Présence indiquée à la main. */
  manual: boolean
}

/** Fiche présente dans une scène. */
export interface SceneEntity {
  entityId: number
  linked: number
  found: number
  manual: boolean
}

// ───────────────────────── Texte et détection ─────────────────────────

/** Mise en forme d'une saisie de nom : espaces superflus retirés, NFC. */
export function cleanName(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/gu, ' ').trim()
}

/** Forme comparable (sans casse ni accents) pour filtres et suggestions. */
export function foldForSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Noms et surnoms utilisables pour la détection (longueur minimale, sans doublon). */
export function detectionTerms(name: string, aliases: readonly string[]): string[] {
  const seen = new Set<string>()
  const terms: string[] = []
  for (const raw of [name, ...aliases]) {
    const term = cleanName(raw)
    if (Array.from(term).length < MIN_DETECT_LENGTH || seen.has(term)) continue
    seen.add(term)
    terms.push(term)
  }
  return terms
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

/**
 * Expression qui reconnaît l'un des termes comme mot entier. La casse compte (un prénom
 * commun comme « Rose » ne doit pas s'accrocher à la fleur en début de phrase : l'auteur
 * peut aussi désactiver la détection d'une fiche). Les espaces du terme acceptent toute
 * espace (insécable comprise), l'apostrophe droite vaut l'apostrophe courbe.
 */
export function buildDetector(terms: readonly string[]): RegExp | null {
  if (terms.length === 0) return null
  const alternatives = [...terms]
    .sort((a, b) => b.length - a.length)
    .map((term) => escapeRegex(term).replace(/\s+/gu, '\\s+').replace(/['’]/gu, "['’]"))
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}_])`, 'gu')
}

/** Nombre d'occurrences d'un détecteur dans un texte. */
export function countMatches(detector: RegExp | null, text: string): number {
  if (!detector) return 0
  detector.lastIndex = 0
  let count = 0
  while (detector.exec(text) !== null) {
    count++
    if (detector.lastIndex === 0) break // garde-fou (ne devrait pas arriver)
  }
  return count
}

/** Suggestions de mention : fiches dont le nom ou un surnom commence par la saisie, puis la contient. */
export interface MentionCandidate {
  entityId: number
  /** Texte qui sera inséré (le nom, ou le surnom reconnu). */
  text: string
  /** Nom de la fiche (affiché quand le texte inséré est un surnom). */
  name: string
  categoryId: number
}

export function matchMentionCandidates(
  entities: readonly Pick<EntitySummary, 'id' | 'categoryId' | 'name' | 'aliases' | 'trashed'>[],
  query: string,
  limit = 8
): MentionCandidate[] {
  const needle = foldForSearch(query.trim())
  const starts: MentionCandidate[] = []
  const contains: MentionCandidate[] = []
  for (const entity of entities) {
    if (entity.trashed) continue
    for (const text of [entity.name, ...entity.aliases]) {
      const haystack = foldForSearch(text)
      if (needle.length > 0 && !haystack.includes(needle)) continue
      const candidate = {
        entityId: entity.id,
        text,
        name: entity.name,
        categoryId: entity.categoryId
      }
      if (needle.length === 0 || haystack.startsWith(needle)) starts.push(candidate)
      else contains.push(candidate)
      break // une seule proposition par fiche : la première qui correspond
    }
  }
  const byName = (a: MentionCandidate, b: MentionCandidate): number =>
    a.text.localeCompare(b.text, 'fr')
  return [...starts.sort(byName), ...contains.sort(byName)].slice(0, limit)
}
