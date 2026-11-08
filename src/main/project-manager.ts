import { AppError } from '@shared/errors'
import type { NewProjectInput, OpenedProject, RecentProject } from '@shared/project'
import { addRecent, listRecents, removeRecent } from './data/recents'
import { ProjectSession } from './data/project-session'

export interface ProjectManagerOptions {
  /** Intervalle de la sauvegarde automatique (ms). Défaut : 10 minutes. */
  autoBackupIntervalMs?: number
  now?: () => Date
}

/**
 * Gère le projet actuellement ouvert (un seul à la fois), la liste des projets récents
 * et la sauvegarde automatique périodique. Sans dépendance à Electron (chemins injectés).
 */
export class ProjectManager {
  private session: ProjectSession | null = null
  private timer: NodeJS.Timeout | null = null
  private listener: ((session: ProjectSession | null) => void) | null = null

  constructor(
    private readonly recentsFile: string,
    private readonly options: ProjectManagerOptions = {}
  ) {}

  /** Notifié à chaque ouverture (session) et fermeture (null) de projet. */
  onSessionChange(listener: (session: ProjectSession | null) => void): void {
    this.listener = listener
  }

  get current(): ProjectSession | null {
    return this.session
  }

  requireSession(): ProjectSession {
    if (!this.session) throw new AppError('no-project')
    return this.session
  }

  create(parentDir: string, input: NewProjectInput): OpenedProject {
    this.close()
    const session = ProjectSession.create(parentDir, input, this.sessionOptions())
    return this.adopt(session)
  }

  open(dir: string): OpenedProject {
    this.close()
    const session = ProjectSession.open(dir, this.sessionOptions())
    return this.adopt(session)
  }

  close(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    const session = this.session
    this.session = null
    session?.close()
    if (session) this.notify(null)
  }

  private notify(session: ProjectSession | null): void {
    try {
      this.listener?.(session)
    } catch (error) {
      // Un écouteur défaillant ne doit jamais empêcher d'ouvrir ou de fermer un projet.
      console.error('[imagina] écouteur de session', error)
    }
  }

  listRecent(): RecentProject[] {
    return listRecents(this.recentsFile)
  }

  isRecent(path: string): boolean {
    return this.listRecent().some((r) => r.path === path)
  }

  forgetRecent(path: string): void {
    removeRecent(this.recentsFile, path)
  }

  private sessionOptions(): { now?: () => Date } {
    return this.options.now ? { now: this.options.now } : {}
  }

  private adopt(session: ProjectSession): OpenedProject {
    this.session = session
    this.notify(session)
    const opened = session.getOpenedProject()
    try {
      addRecent(this.recentsFile, {
        path: session.dir,
        title: opened.meta.title,
        author: opened.meta.author,
        openedAt: (this.options.now?.() ?? new Date()).toISOString()
      })
    } catch {
      /* la liste des récents est accessoire : ne jamais empêcher l'ouverture */
    }
    const interval = this.options.autoBackupIntervalMs ?? 10 * 60 * 1000
    this.timer = setInterval(() => {
      try {
        this.session?.autoBackupTick()
      } catch {
        /* réessaiera au prochain tour */
      }
    }, interval)
    this.timer.unref()
    return opened
  }
}
