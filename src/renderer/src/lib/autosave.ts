export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

export interface AutosaverOptions {
  /** Écrit la valeur ; doit rejeter en cas d'échec. */
  save: (value: string) => Promise<void>
  onStatus?: (status: SaveStatus) => void
  /** Délai sans frappe avant l'enregistrement. */
  delayMs?: number
  /** Délai maximal entre deux enregistrements pendant une frappe continue. */
  maxWaitMs?: number
  /** Délai avant une nouvelle tentative après un échec. */
  retryMs?: number
}

/**
 * Enregistrement automatique : regroupe les modifications (debounce) tout en garantissant un
 * enregistrement au plus tard après `maxWaitMs`. En cas d'échec, la valeur la plus récente est
 * conservée et réessayée ; rien n'est jamais abandonné silencieusement.
 */
export class Autosaver {
  private pending: string | null = null
  private inFlight: Promise<void> | null = null
  private failed = false
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private maxTimer: ReturnType<typeof setTimeout> | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  private current: SaveStatus = 'idle'

  private readonly delayMs: number
  private readonly maxWaitMs: number
  private readonly retryMs: number

  constructor(private readonly options: AutosaverOptions) {
    this.delayMs = options.delayMs ?? 800
    this.maxWaitMs = options.maxWaitMs ?? 5000
    this.retryMs = options.retryMs ?? 3000
  }

  get status(): SaveStatus {
    return this.current
  }

  get hasPending(): boolean {
    return this.pending !== null || this.inFlight !== null
  }

  /** Signale une nouvelle valeur à enregistrer (la plus récente remplace les précédentes). */
  schedule(value: string): void {
    if (this.disposed) return
    this.pending = value
    this.setStatus('dirty')
    if (this.retryTimer) {
      clearTimeout(this.retryTimer)
      this.retryTimer = null
    }
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => void this.flush(), this.delayMs)
    this.maxTimer ??= setTimeout(() => void this.flush(), this.maxWaitMs)
  }

  /** Enregistre immédiatement tout ce qui est en attente et attend la fin. */
  async flush(): Promise<void> {
    this.clearTimers()
    for (;;) {
      if (this.inFlight) {
        await this.inFlight
        continue
      }
      if (this.pending === null) return
      if (this.failed) {
        // Une nouvelle tentative explicite (flush) repart de zéro, mais une seule fois par appel.
        this.failed = false
        await this.startSave()
        return
      }
      await this.startSave()
      if (this.failed) return
    }
  }

  dispose(): void {
    this.disposed = true
    this.clearTimers()
  }

  private startSave(): Promise<void> {
    const value = this.pending
    if (value === null) return Promise.resolve()
    this.pending = null
    this.setStatus('saving')
    const promise = this.options
      .save(value)
      .then(
        () => {
          this.failed = false
          // Si une nouvelle valeur est arrivée pendant l'écriture, on reste « dirty ».
          if (this.pending === null) this.setStatus('saved')
        },
        () => {
          this.failed = true
          if (this.pending === null) this.pending = value // on garde la dernière valeur connue
          this.setStatus('error')
          this.armRetry()
        }
      )
      .finally(() => {
        this.inFlight = null
      })
    this.inFlight = promise
    return promise
  }

  private armRetry(): void {
    if (this.disposed || this.retryTimer) return
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      void this.flush()
    }, this.retryMs)
  }

  private clearTimers(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    if (this.maxTimer) clearTimeout(this.maxTimer)
    this.debounceTimer = null
    this.maxTimer = null
  }

  private setStatus(status: SaveStatus): void {
    if (this.current === status) return
    this.current = status
    this.options.onStatus?.(status)
  }
}
