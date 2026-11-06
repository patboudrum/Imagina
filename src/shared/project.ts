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
  trashed: boolean
  updatedAt: string
}

/** Nœud complet, chargé à l'ouverture d'une scène. */
export interface NodeDetail extends NodeSummary {
  synopsis: string
  notes: string
  /** Document ProseMirror sérialisé en JSON. */
  contentJson: string
}

export interface SaveContentResult {
  nodeId: number
  wordCount: number
  charCount: number
  /** Total de mots du projet après l'enregistrement. */
  projectWordCount: number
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
  nodes: NodeSummary[]
  projectWordCount: number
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
