/** Contrat IPC partagé entre le processus principal, le preload et l'interface. */
import type {
  AiAssistRequest,
  AiChatRequest,
  AiModelInfo,
  AiState,
  AiStreamEvent,
  AiSettings
} from './ai'
import type { AppSettings, BackupSettings, IntegrityReport } from './app-settings'
import type { Result } from './errors'
import type { StatsOverview, TextScope, TextStats } from './stats'
import type { CsvExportInput } from './stats-validation'
import type {
  ArchiveResult,
  CoverInfo,
  ExportOptions,
  ExportPreview,
  ExportResult,
  ExportTemplate,
  TemplateOptions
} from './export'
import type { ImportApplyInput, ImportOptions, ImportOutcome, ImportPreview } from './import'
import type { CheckItem, CheckedItem, GrammarState } from './grammar'
import type {
  BackupInfo,
  ManuscriptItem,
  NewProjectInput,
  NodeDetail,
  NodeKind,
  NodeMetaPatch,
  NodeSummary,
  OpenedProject,
  PlanChange,
  RecentProject,
  SaveContentResult,
  SnapshotDetail,
  SnapshotInfo,
  StatusChange,
  TagChange
} from './project'
import type {
  ResearchChange,
  ResearchCreateInput,
  ResearchDetail,
  ResearchFileData,
  ResearchImportFile,
  ResearchImportResult,
  ResearchItemSummary,
  ResearchLinkKind,
  ResearchPatch,
  ResearchPreview
} from './research'
import type {
  ReplaceBatch,
  ReplaceOutcome,
  ReplaceRequest,
  SavedSearch,
  SearchQuery,
  SearchResults,
  UndoOutcome
} from './search'
import type {
  CategoryPatch,
  EntityDetail,
  EntityPatch,
  EntitySummary,
  Occurrence,
  SceneEntity,
  WorldChange
} from './world'

export type ThemeSource = 'light' | 'dark' | 'system'

export const THEME_SOURCES: readonly ThemeSource[] = ['light', 'dark', 'system']

export function isThemeSource(value: unknown): value is ThemeSource {
  return typeof value === 'string' && (THEME_SOURCES as readonly string[]).includes(value)
}

/** Canaux IPC (un seul endroit pour éviter les chaînes magiques). */
export const IPC = {
  setThemeSource: 'theme:set-source',
  getAppInfo: 'app:get-info',
  showLicenses: 'app:show-licenses',
  setFullScreen: 'window:set-full-screen',
  fullScreenChanged: 'window:full-screen-changed',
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
  nodeSetWordGoal: 'node:set-word-goal',
  nodeGetNotes: 'node:get-notes',
  nodeUpdateMeta: 'node:update-meta',
  nodeSetTags: 'node:set-tags',
  nodeMove: 'node:move',
  nodeDuplicate: 'node:duplicate',
  nodeTrash: 'node:trash',
  nodeRestore: 'node:restore',
  nodePurge: 'node:purge',
  nodeEmptyTrash: 'node:empty-trash',
  nodeMerge: 'node:merge',
  nodeSplit: 'node:split',
  nodeManuscript: 'node:manuscript',
  statusCreate: 'status:create',
  statusUpdate: 'status:update',
  statusDelete: 'status:delete',
  statusReorder: 'status:reorder',
  tagCreate: 'tag:create',
  tagUpdate: 'tag:update',
  tagDelete: 'tag:delete',
  snapshotCreate: 'snapshot:create',
  snapshotList: 'snapshot:list',
  snapshotGet: 'snapshot:get',
  snapshotRestore: 'snapshot:restore',
  snapshotDelete: 'snapshot:delete',
  projectSetWordGoal: 'project:set-word-goal',
  projectSetDailyGoal: 'project:set-daily-goal',
  backupCreate: 'backup:create',
  backupList: 'backup:list',
  backupOpenFolder: 'backup:open-folder',
  projectCheckIntegrity: 'project:check-integrity',
  settingsGet: 'settings:get',
  settingsSetBackup: 'settings:set-backup',
  grammarState: 'grammar:state',
  grammarCheck: 'grammar:check',
  grammarSuggest: 'grammar:suggest',
  grammarSetEnabled: 'grammar:set-enabled',
  grammarAddWord: 'grammar:add-word',
  grammarRemoveWord: 'grammar:remove-word',
  grammarIgnoreRule: 'grammar:ignore-rule',
  grammarReactivateRule: 'grammar:reactivate-rule',
  grammarSetOptions: 'grammar:set-options',
  worldLoad: 'world:load',
  worldGet: 'world:get',
  worldCategoryCreate: 'world:category-create',
  worldCategoryUpdate: 'world:category-update',
  worldCategoryDelete: 'world:category-delete',
  worldEntityCreate: 'world:entity-create',
  worldEntityUpdate: 'world:entity-update',
  worldEntityTrash: 'world:entity-trash',
  worldEntityRestore: 'world:entity-restore',
  worldEntityPurge: 'world:entity-purge',
  worldEmptyTrash: 'world:empty-trash',
  worldRelationAdd: 'world:relation-add',
  worldRelationUpdate: 'world:relation-update',
  worldRelationRemove: 'world:relation-remove',
  worldOccurrences: 'world:occurrences',
  worldSceneEntities: 'world:scene-entities',
  worldSetPresence: 'world:set-presence',
  worldChooseImage: 'world:choose-image',
  worldClearImage: 'world:clear-image',
  worldImage: 'world:image',
  researchLoad: 'research:load',
  researchGet: 'research:get',
  researchFolderCreate: 'research:folder-create',
  researchFolderRename: 'research:folder-rename',
  researchFolderDelete: 'research:folder-delete',
  researchCreate: 'research:create',
  researchUpdate: 'research:update',
  researchSetTags: 'research:set-tags',
  researchImportFiles: 'research:import-files',
  researchChooseFiles: 'research:choose-files',
  researchTrash: 'research:trash',
  researchRestore: 'research:restore',
  researchPurge: 'research:purge',
  researchEmptyTrash: 'research:empty-trash',
  researchLinkAdd: 'research:link-add',
  researchLinkRemove: 'research:link-remove',
  researchFile: 'research:file',
  researchPreview: 'research:preview',
  researchReveal: 'research:reveal',
  researchOpenUrl: 'research:open-url',
  searchRun: 'search:run',
  searchReplace: 'search:replace',
  searchBatches: 'search:batches',
  searchUndo: 'search:undo',
  searchSavedList: 'search:saved-list',
  searchSavedCreate: 'search:saved-create',
  searchSavedUpdate: 'search:saved-update',
  searchSavedDelete: 'search:saved-delete',
  statsOverview: 'stats:overview',
  statsText: 'stats:text',
  statsSetDeadline: 'stats:set-deadline',
  statsExportCsv: 'stats:export-csv',
  exportPreview: 'export:preview',
  exportRun: 'export:run',
  exportTemplates: 'export:templates',
  exportTemplateSave: 'export:template-save',
  exportTemplateDelete: 'export:template-delete',
  exportCover: 'export:cover',
  exportCoverPick: 'export:cover-pick',
  exportCoverRemove: 'export:cover-remove',
  exportArchive: 'export:archive',
  exportReveal: 'export:reveal',
  importChoose: 'import:choose',
  importPreview: 'import:preview',
  importApply: 'import:apply',
  importCancel: 'import:cancel',
  projectRestoreArchive: 'project:restore-archive',
  aiState: 'ai:state',
  aiUpdateSettings: 'ai:update-settings',
  aiSetKey: 'ai:set-key',
  aiClearKey: 'ai:clear-key',
  aiSetProjectEnabled: 'ai:set-project-enabled',
  aiModels: 'ai:models',
  aiChat: 'ai:chat',
  aiAssist: 'ai:assist',
  aiCancel: 'ai:cancel',
  /** main → renderer : morceau, fin ou erreur d'une réponse de l'IA. */
  aiStream: 'ai:stream',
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
  /** Rang parmi les enfants du parent (par défaut : à la fin). */
  index?: number
}

export interface MoveNodeInput {
  id: number
  /** Nouveau parent (null = racine). */
  parentId: number | null
  /** Rang final parmi les enfants du nouveau parent. */
  index: number
}

export interface SplitSceneInput {
  id: number
  /** Texte qui reste dans la scène. */
  beforeJson: string
  /** Texte de la nouvelle scène. */
  afterJson: string
  /** Titre de la nouvelle scène. */
  title: string
}

export interface LabelInput {
  name: string
  color: string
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
  /** Montre le fichier LICENSE dans l'explorateur de fichiers (les notices sont à côté). */
  showLicenses(): Promise<void>
  /** Met la fenêtre en plein écran ou la rétablit (mode sans distraction). */
  setFullScreen(fullScreen: boolean): Promise<void>
  /** Appelé quand la fenêtre entre ou sort du plein écran (y compris par le système). Retourne la désinscription. */
  onFullScreenChange(handler: (fullScreen: boolean) => void): () => void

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
    /** Objectif de mots du projet ; `null` le retire. */
    setWordGoal(goal: number | null): Promise<Result<number | null>>
    /** Objectif de mots par jour ; `null` le retire. */
    setDailyGoal(goal: number | null): Promise<Result<number | null>>
    /**
     * Restaure une archive ZIP du projet dans un nouveau dossier (deux boîtes de dialogue natives :
     * l'archive, puis le dossier d'accueil) et l'ouvre ; `null` si annulé. Rien n'est écrasé.
     */
    restoreArchive(): Promise<Result<OpenedProject | null>>
  }

  nodes: {
    /** Retourne le plan complet ; `focusId` est l'élément créé. */
    create(input: CreateNodeInput): Promise<Result<PlanChange>>
    get(id: number): Promise<Result<NodeDetail>>
    getNotes(id: number): Promise<Result<string>>
    /** Synopsis, notes, point de vue, lieu, date, statut : seuls les champs fournis changent. */
    updateMeta(id: number, patch: NodeMetaPatch): Promise<Result<NodeSummary>>
    setTags(id: number, tagIds: number[]): Promise<Result<NodeSummary>>
    move(input: MoveNodeInput): Promise<Result<PlanChange>>
    /** Copie avec descendants, juste après l'original ; `title` est le titre de la copie. */
    duplicate(id: number, title: string): Promise<Result<PlanChange>>
    trash(id: number): Promise<Result<PlanChange>>
    restore(id: number): Promise<Result<PlanChange>>
    /** Suppression définitive (élément de la corbeille uniquement). */
    purge(id: number): Promise<Result<PlanChange>>
    emptyTrash(): Promise<Result<PlanChange>>
    /** Fusionne avec l'élément suivant du même type. */
    merge(id: number): Promise<Result<PlanChange>>
    split(input: SplitSceneInput): Promise<Result<PlanChange>>
    /** Manuscrit continu (lecture seule). */
    manuscript(): Promise<Result<ManuscriptItem[]>>
    saveContent(input: SaveContentInput): Promise<Result<SaveContentResult>>
    rename(id: number, title: string): Promise<Result<NodeSummary>>
    /** Objectif de mots d'une scène ou d'un chapitre ; `null` le retire. */
    setWordGoal(id: number, goal: number | null): Promise<Result<NodeSummary>>
  }

  statuses: {
    create(input: LabelInput): Promise<Result<StatusChange>>
    update(id: number, patch: Partial<LabelInput>): Promise<Result<StatusChange>>
    remove(id: number): Promise<Result<StatusChange>>
    /** Nouvel ordre : tous les identifiants existants. */
    reorder(ids: number[]): Promise<Result<StatusChange>>
  }

  tags: {
    create(input: LabelInput): Promise<Result<TagChange>>
    update(id: number, patch: Partial<LabelInput>): Promise<Result<TagChange>>
    remove(id: number): Promise<Result<TagChange>>
  }

  snapshots: {
    create(nodeId: number, label: string): Promise<Result<SnapshotInfo>>
    list(nodeId: number): Promise<Result<SnapshotInfo[]>>
    get(id: number): Promise<Result<SnapshotDetail>>
    /** Remplace le texte de la scène (l'ancien est conservé dans un nouvel instantané). */
    restore(id: number): Promise<Result<SaveContentResult>>
    remove(id: number): Promise<Result<null>>
  }

  backups: {
    create(): Promise<Result<BackupInfo>>
    list(): Promise<Result<BackupInfo[]>>
    /** Ouvre le dossier des sauvegardes du projet dans le gestionnaire de fichiers. */
    openFolder(): Promise<Result<null>>
  }

  /** Vérification d'intégrité du projet ouvert (lecture seule). */
  checkIntegrity(): Promise<Result<IntegrityReport>>

  settings: {
    get(): Promise<Result<AppSettings>>
    /** Modifie la sauvegarde automatique (intervalle, conservation) ; effet immédiat. */
    setBackup(patch: Partial<BackupSettings>): Promise<Result<AppSettings>>
  }

  grammar: {
    /** État de la correction pour le projet ouvert (réglage, dictionnaire, règles ignorées). */
    state(): Promise<Result<GrammarState>>
    /** Vérifie des paragraphes ; `epoch` permet d'écarter les résultats devenus caducs. */
    check(items: CheckItem[]): Promise<Result<{ epoch: number; results: CheckedItem[] }>>
    /** Suggestions d'orthographe pour un mot. */
    suggest(word: string): Promise<Result<string[]>>
    /** Active ou coupe la correction pour ce projet. */
    setEnabled(enabled: boolean): Promise<Result<GrammarState>>
    addWord(word: string): Promise<Result<GrammarState>>
    removeWord(id: number): Promise<Result<GrammarState>>
    ignoreRule(ruleId: string): Promise<Result<GrammarState>>
    reactivateRule(ruleId: string): Promise<Result<GrammarState>>
    /** Écarts de catégories de contrôle par rapport aux valeurs par défaut. */
    setOptions(options: Record<string, boolean>): Promise<Result<GrammarState>>
  }

  world: {
    /** État complet du Monde (catégories, fiches sans contenu, relations). */
    load(): Promise<Result<WorldChange>>
    get(id: number): Promise<Result<EntityDetail>>
    /** `focusId` du résultat = catégorie créée. */
    createCategory(input: {
      name: string
      singular?: string
      color: string
    }): Promise<Result<WorldChange>>
    updateCategory(id: number, patch: CategoryPatch): Promise<Result<WorldChange>>
    /** Une catégorie de l'auteur, seulement si elle ne contient aucune fiche. */
    removeCategory(id: number): Promise<Result<WorldChange>>
    /** `focusId` du résultat = fiche créée. */
    createEntity(input: {
      categoryId: number
      name: string
      parentId?: number | null
    }): Promise<Result<WorldChange>>
    /** Seuls les champs fournis changent ; `fields` et `answers` sont fusionnés clé par clé. */
    updateEntity(id: number, patch: EntityPatch): Promise<Result<EntitySummary>>
    trashEntity(id: number): Promise<Result<WorldChange>>
    restoreEntity(id: number): Promise<Result<WorldChange>>
    /** Suppression définitive (fiche de la corbeille uniquement, sauvegarde préalable). */
    purgeEntity(id: number): Promise<Result<WorldChange>>
    emptyTrash(): Promise<Result<WorldChange>>
    addRelation(input: {
      fromId: number
      toId: number
      label: string
    }): Promise<Result<WorldChange>>
    updateRelation(id: number, label: string): Promise<Result<WorldChange>>
    removeRelation(id: number): Promise<Result<WorldChange>>
    /** Scènes où apparaît une fiche. */
    occurrences(entityId: number): Promise<Result<Occurrence[]>>
    /** Fiches présentes dans une scène. */
    sceneEntities(nodeId: number): Promise<Result<SceneEntity[]>>
    setPresence(input: {
      nodeId: number
      entityId: number
      present: boolean
    }): Promise<Result<SceneEntity[]>>
    /** Choix d'une image par une boîte de dialogue native ; `null` si annulé. */
    chooseImage(id: number): Promise<Result<EntitySummary | null>>
    clearImage(id: number): Promise<Result<EntitySummary>>
    /** Image de la fiche en URL `data:` ; `null` sans image. */
    image(id: number): Promise<Result<string | null>>
  }

  research: {
    /** État complet de la Recherche (dossiers, documents sans leur texte, liens). */
    load(): Promise<Result<ResearchChange>>
    /** Texte complet d'un document. */
    get(id: number): Promise<Result<ResearchDetail>>
    createFolder(name: string): Promise<Result<ResearchChange>>
    renameFolder(id: number, name: string): Promise<Result<ResearchChange>>
    /** Les documents du dossier ne sont pas supprimés : ils sortent du dossier. */
    deleteFolder(id: number): Promise<Result<ResearchChange>>
    /** Note, adresse web ou citation ; `focusId` du résultat = document créé. */
    create(input: ResearchCreateInput): Promise<Result<ResearchChange>>
    /** Seuls les champs fournis changent. */
    update(id: number, patch: ResearchPatch): Promise<Result<ResearchItemSummary>>
    setTags(id: number, tagIds: number[]): Promise<Result<ResearchItemSummary>>
    /** Fichiers déposés dans la fenêtre (contenu fourni par l'interface). */
    importFiles(
      files: ResearchImportFile[],
      folderId: number | null
    ): Promise<Result<ResearchImportResult>>
    /** Choix de fichiers par une boîte de dialogue native ; `null` si annulé. */
    chooseFiles(folderId: number | null): Promise<Result<ResearchImportResult | null>>
    trash(id: number): Promise<Result<ResearchChange>>
    restore(id: number): Promise<Result<ResearchChange>>
    /** Suppression définitive (corbeille uniquement, sauvegarde préalable). */
    purge(id: number): Promise<Result<ResearchChange>>
    emptyTrash(): Promise<Result<ResearchChange>>
    link(input: {
      itemId: number
      kind: ResearchLinkKind
      targetId: number
    }): Promise<Result<ResearchChange>>
    unlink(input: {
      itemId: number
      kind: ResearchLinkKind
      targetId: number
    }): Promise<Result<ResearchChange>>
    /** Contenu du fichier (image, PDF) pour l'afficher. */
    file(id: number): Promise<Result<ResearchFileData>>
    /** Aperçu d'un fichier texte, Markdown ou DOCX. */
    preview(id: number): Promise<Result<ResearchPreview>>
    /** Montre le fichier dans le gestionnaire de fichiers du système. */
    reveal(id: number): Promise<Result<null>>
    /** Ouvre l'adresse du document dans le navigateur du système. */
    openUrl(id: number): Promise<Result<null>>
  }

  search: {
    /** Recherche ; avec `replacement`, chaque occurrence indique le texte qui la remplacerait. */
    run(query: SearchQuery, replacement: string | null): Promise<Result<SearchResults>>
    /** Remplace dans les éléments montrés par l'aperçu (sauvegarde préalable, annulable). */
    replace(request: ReplaceRequest): Promise<Result<ReplaceOutcome>>
    batches(): Promise<Result<ReplaceBatch[]>>
    undo(batchId: number): Promise<Result<UndoOutcome>>
    savedList(): Promise<Result<SavedSearch[]>>
    savedCreate(name: string, query: SearchQuery): Promise<Result<SavedSearch[]>>
    savedUpdate(
      id: number,
      patch: { name?: string; query?: SearchQuery }
    ): Promise<Result<SavedSearch[]>>
    savedDelete(id: number): Promise<Result<SavedSearch[]>>
  }

  stats: {
    /** Journal d'écriture, séances, objectifs : de quoi dessiner les graphiques. */
    overview(): Promise<Result<StatsOverview>>
    /** Analyse du texte enregistré (manuscrit entier ou un élément et son contenu). */
    text(scope: TextScope): Promise<Result<TextStats>>
    /** Date limite (AAAA-MM-JJ) ; null la retire. */
    setDeadline(day: string | null): Promise<Result<string | null>>
    /** Enregistre un CSV via une boîte de dialogue native ; chemin choisi, ou null si annulé. */
    exportCsv(input: CsvExportInput): Promise<Result<string | null>>
  }

  export: {
    /** Aperçu (HTML autonome, premières scènes seulement) de ce qui serait exporté. */
    preview(options: ExportOptions): Promise<Result<ExportPreview>>
    /** Compose l'export et l'enregistre via une boîte de dialogue native ; null si annulé. */
    run(options: ExportOptions): Promise<Result<ExportResult | null>>
    /** Modèles de l'utilisateur (les modèles intégrés sont dans l'interface). */
    templates(): Promise<Result<ExportTemplate[]>>
    /** Crée un modèle, ou remplace celui du même nom. */
    saveTemplate(name: string, options: TemplateOptions): Promise<Result<ExportTemplate[]>>
    deleteTemplate(id: string): Promise<Result<ExportTemplate[]>>
    /** Couverture du projet (PNG ou JPEG), ou null. */
    cover(): Promise<Result<CoverInfo | null>>
    /** Choisit une image dans une boîte de dialogue native ; null si annulé. */
    pickCover(): Promise<Result<CoverInfo | null>>
    removeCover(): Promise<Result<null>>
    /** Archive ZIP complète du projet (boîte de dialogue native) ; null si annulé. */
    archive(): Promise<Result<ArchiveResult | null>>
    /** Affiche dans le gestionnaire de fichiers le dernier fichier exporté pendant cette session. */
    reveal(): Promise<Result<boolean>>
  }

  import: {
    /** Choix d'un fichier (.docx, .md, .txt) par une boîte de dialogue native ; aperçu, ou `null` si annulé. */
    choose(): Promise<Result<ImportPreview | null>>
    /** Nouvel aperçu du même fichier avec d'autres réglages. */
    preview(token: string, options: ImportOptions): Promise<Result<ImportPreview>>
    /** Ajoute le manuscrit au projet (copie de sécurité d'abord ; rien d'existant n'est modifié). */
    apply(input: ImportApplyInput): Promise<Result<ImportOutcome>>
    /** Abandonne l'import en attente. */
    cancel(token: string): Promise<Result<null>>
  }

  ai: {
    /** Réglages, clé (état seulement), interrupteur du projet, et ce qui bloque l'usage. */
    state(): Promise<Result<AiState>>
    /** Modifie les réglages de l'IA (changer de destination retire le consentement). */
    updateSettings(patch: Partial<AiSettings>): Promise<Result<AiState>>
    /** Enregistre la clé d'API ; elle ne revient jamais à l'interface. */
    setKey(key: string): Promise<Result<AiState>>
    clearKey(): Promise<Result<AiState>>
    /** Autorise ou coupe l'IA pour le projet ouvert. */
    setProjectEnabled(enabled: boolean): Promise<Result<AiState>>
    /** Modèles du fournisseur choisi (sert aussi de test de connexion). */
    models(): Promise<Result<AiModelInfo[]>>
    /** Lance une réponse ; le texte arrive par `onStream`. */
    chat(request: AiChatRequest): Promise<Result<null>>
    /** Reformule ou enrichit un passage choisi par l'auteur (phase 13b) ; la réponse arrive par `onStream`. */
    assist(request: AiAssistRequest): Promise<Result<null>>
    cancel(requestId: string): Promise<Result<null>>
    /** Écoute les réponses en flux ; retourne la fonction de désinscription. */
    onStream(handler: (event: AiStreamEvent) => void): () => void
  }

  /**
   * Enregistre un gestionnaire appelé avant la fermeture de la fenêtre : il doit écrire
   * tout ce qui est en attente. Retourne la fonction de désinscription.
   */
  onFlushRequest(handler: () => Promise<void>): () => void
}
