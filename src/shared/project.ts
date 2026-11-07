/** Types et règles pures du modèle de données (partagés main / renderer / tests). */

export type ProjectKind = 'novel' | 'short_story'
export const PROJECT_KINDS: readonly ProjectKind[] = ['novel', 'short_story']

export function isProjectKind(value: unknown): value is ProjectKind {
  return typeof value === 'string' && (PROJECT_KINDS as readonly string[]).includes(value)
}

export type NodeKind = 'part' | 'chapter' | 'scene'
export const NODE_KINDS: readonly NodeKind[] = ['part', 'chapter', 'scene']

export function isNodeKind(value: unknown): value is NodeKind {
  return typeof value === 'string' && (NODE_KINDS as readonly string[]).includes(value)
}

/**
 * Hiérarchie autorisée : Projet → Partie (optionnelle) → Chapitre → Scène.
 * Une scène peut aussi être à la racine (nouvelle sans chapitres) ; un chapitre peut être à la racine.
 */
export function canBeChildOf(kind: NodeKind, parentKind: NodeKind | null): boolean {
  switch (kind) {
    case 'part':
      return parentKind === null
    case 'chapter':
      return parentKind === null || parentKind === 'part'
    case 'scene':
      return parentKind === null || parentKind === 'chapter'
  }
}

export interface ProjectMeta {
  title: string
  author: string
  genre: string
  kind: ProjectKind
  synopsis: string
  /** Objectif de mots du projet (null = aucun). */
  wordGoal: number | null
  language: string
  createdAt: string
  updatedAt: string
}

/** Données saisies à la création d'un projet. */
export interface NewProjectInput {
  title: string
  author: string
  genre: string
  kind: ProjectKind
  synopsis: string
  wordGoal: number | null
}

export interface ProjectStatus {
  id: number
  name: string
  color: string
  position: number
}

/** Étiquette libre assignable aux chapitres et scènes (plusieurs par élément). */
export interface ProjectTag {
  id: number
  name: string
  color: string
}

/** Nœud du plan sans son contenu (liste légère, même pour des centaines de scènes). */
export interface NodeSummary {
  id: number
  parentId: number | null
  kind: NodeKind
  position: number
  title: string
  statusId: number | null
  wordCount: number
  charCount: number
  /** Objectif de mots de la scène ou du chapitre (null = aucun). */
  wordGoal: number | null
  /** Résumé court affiché sur les cartes et dans le tableau du plan. */
  synopsis: string
  /** Point de vue (personnage), lieu et date de l'histoire : texte libre. */
  pov: string
  location: string
  storyDate: string
  tagIds: number[]
  trashed: boolean
  updatedAt: string
}

/** Nœud complet, chargé à l'ouverture d'une scène. */
export interface NodeDetail extends NodeSummary {
  notes: string
  /** Document ProseMirror sérialisé en JSON. */
  contentJson: string
}

/** Champs modifiables de la fiche d'un élément (tous facultatifs : seuls ceux fournis changent). */
export interface NodeMetaPatch {
  synopsis?: string
  notes?: string
  pov?: string
  location?: string
  storyDate?: string
  statusId?: number | null
}

/** Résultat d'une opération qui modifie la structure du plan : le plan est renvoyé en entier. */
export interface PlanChange {
  nodes: NodeSummary[]
  projectWordCount: number
  /** Élément à sélectionner ensuite (copie créée, scène fusionnée…), s'il y en a un. */
  focusId: number | null
  /** Vrai si le texte d'au moins une scène a changé : les éditeurs ouverts doivent se recharger. */
  contentChanged: boolean
}

/** Changement de la liste des statuts : les éléments sont renvoyés (le statut supprimé disparaît). */
export interface StatusChange {
  statuses: ProjectStatus[]
  nodes: NodeSummary[]
}

export interface TagChange {
  tags: ProjectTag[]
  nodes: NodeSummary[]
}

export type SnapshotReason = 'manual' | 'before-restore' | 'before-merge' | 'before-split'

export interface SnapshotInfo {
  id: number
  nodeId: number
  label: string
  reason: SnapshotReason
  wordCount: number
  createdAt: string
}

export interface SnapshotDetail extends SnapshotInfo {
  contentJson: string
}

/** Un élément du manuscrit continu (lecture seule), dans l'ordre de lecture. */
export interface ManuscriptItem {
  id: number
  kind: NodeKind
  depth: number
  title: string
  /** Document ProseMirror (scènes) ; vide pour les parties et chapitres. */
  contentJson: string
}

export interface SaveContentResult {
  nodeId: number
  wordCount: number
  charCount: number
  /** Total de mots du projet après l'enregistrement. */
  projectWordCount: number
  /** Mots nets écrits aujourd'hui (jour local), tous nœuds confondus. */
  todayWords: number
  savedAt: string
}

export type BackupReason = 'auto' | 'manual' | 'open' | 'pre-migration'

export interface BackupInfo {
  fileName: string
  reason: BackupReason
  createdAt: string
  sizeBytes: number
}

/** Ce qui s'est passé à l'ouverture si le projet n'avait pas été fermé proprement. */
export type RecoveryStatus =
  | { kind: 'none' }
  /** Fermeture brutale détectée, base saine : aucune donnée perdue. */
  | { kind: 'unclean-shutdown' }
  /** Base endommagée, restaurée depuis une sauvegarde. */
  | { kind: 'restored-from-backup'; backup: string }

export interface OpenedProject {
  /** Chemin absolu du dossier `.imagina`. */
  path: string
  meta: ProjectMeta
  statuses: ProjectStatus[]
  tags: ProjectTag[]
  nodes: NodeSummary[]
  projectWordCount: number
  /** Objectif de mots par jour (null = aucun). */
  dailyGoal: number | null
  /** Mots nets écrits aujourd'hui (jour local). */
  todayWords: number
  recovery: RecoveryStatus
}

export interface RecentProject {
  path: string
  title: string
  author: string
  openedAt: string
  /** Faux si le dossier a été déplacé ou supprimé. */
  exists: boolean
}

/** Document ProseMirror vide (un paragraphe). */
export const EMPTY_DOC_JSON = '{"type":"doc","content":[{"type":"paragraph"}]}'
