/** Contrat IPC partagé entre le processus principal, le preload et l'interface. */
import type { Result } from './errors'
import type {
  BackupInfo,
  NewProjectInput,
  NodeDetail,
  NodeKind,
  NodeSummary,
  OpenedProject,
  RecentProject,
  SaveContentResult
} from './project'

export type ThemeSource = 'light' | 'dark' | 'system'

export const THEME_SOURCES: readonly ThemeSource[] = ['light', 'dark', 'system']

export function isThemeSource(value: unknown): value is ThemeSource {
  return typeof value === 'string' && (THEME_SOURCES as readonly string[]).includes(value)
}

/** Canaux IPC (un seul endroit pour éviter les chaînes magiques). */
export const IPC = {
  setThemeSource: 'theme:set-source',
  getAppInfo: 'app:get-info',
  projectCreate: 'project:create',
  projectOpen: 'project:open',
  projectClose: 'project:close',
  projectCurrent: 'project:current',
  projectListRecent: 'project:list-recent',
  projectForgetRecent: 'project:forget-recent',
  nodeCreate: 'node:create',
  nodeGet: 'node:get',
  nodeSaveContent: 'node:save-content',
  nodeRename: 'node:rename',
  backupCreate: 'backup:create',
  backupList: 'backup:list',
  /** main → renderer : enregistrer immédiatement ce qui est en attente (fermeture imminente). */
  flushRequest: 'app:flush-request',
  /** renderer → main : l'enregistrement demandé est terminé. */
  flushDone: 'app:flush-done'
} as const

export interface AppInfo {
  name: string
  version: string
  platform: string
}

export interface CreateNodeInput {
  kind: NodeKind
  parentId: number | null
  title: string
}

export interface SaveContentInput {
  id: number
  /** Document ProseMirror sérialisé. */
  contentJson: string
}

/** API exposée à l'interface via `window.imagina` (preload, contextIsolation). */
export interface ImaginaApi {
  /** Synchronise le thème natif (barre de titre, menus) avec le thème choisi. */
  setThemeSource(source: ThemeSource): Promise<void>
  getAppInfo(): Promise<AppInfo>

  projects: {
    /** Choix du dossier parent par une boîte de dialogue native ; `null` si annulé. */
    create(input: NewProjectInput): Promise<Result<OpenedProject | null>>
    /** Sans chemin : boîte de dialogue native ; `null` si annulé. */
    open(path?: string): Promise<Result<OpenedProject | null>>
    close(): Promise<Result<null>>
    /** Projet actuellement ouvert (utile après un rechargement de l'interface). */
    current(): Promise<Result<OpenedProject | null>>
    listRecent(): Promise<RecentProject[]>
    forgetRecent(path: string): Promise<void>
  }

  nodes: {
    create(input: CreateNodeInput): Promise<Result<NodeSummary>>
    get(id: number): Promise<Result<NodeDetail>>
    saveContent(input: SaveContentInput): Promise<Result<SaveContentResult>>
    rename(id: number, title: string): Promise<Result<NodeSummary>>
  }

  backups: {
    create(): Promise<Result<BackupInfo>>
    list(): Promise<Result<BackupInfo[]>>
  }

  /**
   * Enregistre un gestionnaire appelé avant la fermeture de la fenêtre : il doit écrire
   * tout ce qui est en attente. Retourne la fonction de désinscription.
   */
  onFlushRequest(handler: () => Promise<void>): () => void
}
