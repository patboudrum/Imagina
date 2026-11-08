import type { CheckItem, CheckedItem, GrammarEngineStatus } from '@shared/grammar'
import { AppError } from '@shared/errors'
import type { GrammarProvider } from './provider'
import type { WorkerRequest, WorkerRequestBody, WorkerResponse } from './protocol'

/** Ce dont on a besoin d'un `worker_thread` (permet de simuler le worker dans les tests). */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void
  on(event: 'message', listener: (message: WorkerResponse) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
  on(event: 'exit', listener: (code: number) => void): unknown
  terminate(): Promise<number>
}

export interface WorkerProviderOptions {
  createWorker: () => WorkerLike
  /** Délai maximal d'une requête avant de considérer le moteur bloqué (ms). */
  requestTimeoutMs?: number
  /** Nombre de plantages tolérés pendant `crashWindowMs` avant de renoncer. */
  maxCrashes?: number
  crashWindowMs?: number
  now?: () => number
}

interface Pending {
  resolve: (value: WorkerResponse & { type: 'result' }) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

/**
 * Fournisseur Grammalecte exécuté dans un `worker_thread`.
 *
 * - Démarrage paresseux : le moteur n'est chargé qu'à la première demande.
 * - Le dictionnaire et les règles ignorées sont mémorisés et renvoyés au moteur après
 *   chaque (re)démarrage, avant toute vérification.
 * - Un plantage ou un blocage ne touche jamais l'application : les requêtes en cours
 *   échouent avec `grammar-unavailable`, le moteur repart à la demande suivante, et on
 *   renonce après `maxCrashes` plantages rapprochés (jusqu'à `retry()`).
 */
export class WorkerGrammarProvider implements GrammarProvider {
  private worker: WorkerLike | null = null
  private nextId = 1
  private readonly pending = new Map<number, Pending>()
  private words: string[] = []
  private ruleIds: string[] = []
  private engineOptions: Record<string, boolean> = {}
  private crashTimes: number[] = []
  private disposed = false
  private _status: GrammarEngineStatus = 'idle'
  private _epoch = 0
  private _version = ''

  constructor(private readonly options: WorkerProviderOptions) {}

  get status(): GrammarEngineStatus {
    return this._status
  }

  get epoch(): number {
    return this._epoch
  }

  /** Version du moteur chargé (vide tant qu'il n'est pas prêt). */
  get version(): string {
    return this._version
  }

  warmUp(): void {
    if (this.disposed || this._status === 'failed') return
    this.ensureStarted()
  }

  async check(items: readonly CheckItem[]): Promise<{ epoch: number; results: CheckedItem[] }> {
    // L'époque est relevée AVANT l'envoi : un résultat calculé avant un changement de
    // dictionnaire ou de réglage porte l'ancienne époque et sera écarté par l'interface.
    const epoch = this._epoch
    const response = await this.request({ type: 'check', items: [...items] })
    return { epoch, results: response as CheckedItem[] }
  }

  async suggest(word: string): Promise<string[]> {
    return (await this.request({ type: 'suggest', word })) as string[]
  }

  async setDictionary(words: readonly string[]): Promise<void> {
    this.words = [...words]
    this._epoch++
    // Inutile de démarrer le moteur pour cela : il recevra le dictionnaire à son démarrage.
    if (this.worker && this._status !== 'failed') {
      await this.send({ type: 'set-dictionary', words: this.words }).catch(() => undefined)
    }
  }

  async setIgnoredRules(ruleIds: readonly string[]): Promise<void> {
    this.ruleIds = [...ruleIds]
    this._epoch++
    if (this.worker && this._status !== 'failed') {
      await this.send({ type: 'set-ignored-rules', ruleIds: this.ruleIds }).catch(() => undefined)
    }
  }

  async setOptions(options: Readonly<Record<string, boolean>>): Promise<void> {
    this.engineOptions = { ...options }
    this._epoch++
    if (this.worker && this._status !== 'failed') {
      await this.send({ type: 'set-options', options: this.engineOptions }).catch(() => undefined)
    }
  }

  /** Autorise un nouveau démarrage après un abandon (plantages répétés). */
  retry(): void {
    this.crashTimes = []
    if (this._status === 'failed') this._status = 'idle'
  }

  async dispose(): Promise<void> {
    this.disposed = true
    const worker = this.worker
    this.worker = null
    this._status = 'idle'
    this.rejectAll(new AppError('grammar-unavailable'))
    await worker?.terminate().catch(() => undefined)
  }

  // ── Interne ──────────────────────────────────────────────────────────────

  private async request(
    request: WorkerRequestBody
  ): Promise<CheckedItem[] | string[] | number | null> {
    if (this.disposed) throw new AppError('grammar-unavailable')
    if (this._status === 'failed') throw new AppError('grammar-unavailable')
    this.ensureStarted()
    return this.send(request)
  }

  private send(request: WorkerRequestBody): Promise<CheckedItem[] | string[] | number | null> {
    const worker = this.worker
    if (!worker) return Promise.reject(new AppError('grammar-unavailable'))
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // Le moteur ne répond plus (expression régulière pathologique…) : on le relance.
        this.handleCrash(worker, new Error('timeout'))
      }, this.options.requestTimeoutMs ?? 30_000)
      timer.unref()
      this.pending.set(id, {
        resolve: (message) => resolve(message.result),
        reject,
        timer
      })
      worker.postMessage({ ...request, id } as WorkerRequest)
    })
  }

  private ensureStarted(): void {
    if (this.worker) return
    this._status = 'loading'
    const worker = this.options.createWorker()
    this.worker = worker

    worker.on('message', (message) => this.onMessage(worker, message))
    worker.on('error', (error) => this.handleCrash(worker, error))
    worker.on('exit', () => this.handleCrash(worker, new Error('exit')))

    // État initial du moteur, avant toute vérification (les messages sont traités dans l'ordre).
    if (this.words.length > 0) {
      void this.send({ type: 'set-dictionary', words: this.words }).catch(() => undefined)
    }
    if (this.ruleIds.length > 0) {
      void this.send({ type: 'set-ignored-rules', ruleIds: this.ruleIds }).catch(() => undefined)
    }
    if (Object.keys(this.engineOptions).length > 0) {
      void this.send({ type: 'set-options', options: this.engineOptions }).catch(() => undefined)
    }
  }

  private onMessage(worker: WorkerLike, message: WorkerResponse): void {
    if (worker !== this.worker) return
    switch (message.type) {
      case 'ready':
        this._status = 'ready'
        this._version = message.version
        return
      case 'load-failed':
        console.error('[imagina] le correcteur n’a pas pu être chargé :', message.message)
        // Inutile de réessayer : le même fichier échouerait de la même façon.
        this.crashTimes = new Array(this.options.maxCrashes ?? 3).fill(this.now())
        return
      case 'result':
      case 'error': {
        const pending = this.pending.get(message.id)
        if (!pending) return
        this.pending.delete(message.id)
        clearTimeout(pending.timer)
        if (message.type === 'result') pending.resolve(message)
        else pending.reject(new Error(message.message))
      }
    }
  }

  private handleCrash(worker: WorkerLike, error: Error): void {
    if (worker !== this.worker) return // déjà traité (erreur puis sortie)
    this.worker = null
    void worker.terminate().catch(() => undefined)
    this._epoch++
    this.rejectAll(new AppError('grammar-unavailable'))
    if (this.disposed) return

    const now = this.now()
    const windowMs = this.options.crashWindowMs ?? 60_000
    this.crashTimes = [...this.crashTimes.filter((t) => now - t < windowMs), now]
    const tooMany = this.crashTimes.length >= (this.options.maxCrashes ?? 3)
    this._status = tooMany ? 'failed' : 'idle'
    if (error.message !== 'exit') console.error('[imagina] le correcteur s’est arrêté :', error)
  }

  private rejectAll(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
      this.pending.delete(id)
    }
  }

  private now(): number {
    return this.options.now ? this.options.now() : Date.now()
  }
}
