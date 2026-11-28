import {
  activeModel,
  isRemote,
  type AiAssistRequest,
  type AiChatRequest,
  type AiModelInfo,
  type AiSettings,
  type AiState,
  type AiStreamEvent
} from '@shared/ai'
import { AppError, type ErrorCode } from '@shared/errors'
import type { ProjectSession } from '../data/project-session'
import { OllamaProvider } from './ollama-provider'
import { OpenRouterProvider } from './openrouter-provider'
import { buildAssistMessages } from './prompts'
import type { AiProvider, AiProviderMessage, FetchLike } from './provider'
import type { SecretStore } from './secret-store'

/** Délai d'attente d'un appel qui ne transfère pas de texte (liste des modèles). */
const LIST_TIMEOUT_MS = 15_000
/** Délai sans aucun octet reçu pendant une réponse (un modèle local peut mettre du temps à se charger). */
const IDLE_TIMEOUT_MS = 180_000

/** Consignes données au modèle ; ajoutées par ce service, jamais par l'interface. */
export const SYSTEM_PROMPT =
  "Tu es un assistant d'écriture pour un auteur francophone qui rédige un roman. " +
  'Réponds en français, avec une typographie française soignée. Sois concis et concret. ' +
  "Ne prétends pas avoir lu le manuscrit : tu ne vois que ce que l'auteur t'écrit ici."

export interface AiServiceOptions {
  getSettings: () => AiSettings
  updateSettings: (patch: Partial<AiSettings>) => AiSettings
  secrets: SecretStore
  currentSession: () => ProjectSession | null
  /** Réseau injectable (tests). */
  fetchImpl?: FetchLike
  /** Où envoyer les événements d'une réponse en flux. */
  emit: (event: AiStreamEvent) => void
}

/**
 * Orchestre l'IA : réglages, interrupteurs (global, projet), consentement, clé, fournisseurs et
 * réponses en flux annulables. Sans dépendance à Electron.
 *
 * Règles (ADR-022) : rien n'est contacté tant que l'IA n'est pas activée globalement ET pour le
 * projet ; un fournisseur distant exige en plus le consentement explicite ; une seule réponse à la fois.
 */
export class AiService {
  private active: { requestId: string; controller: AbortController } | null = null

  constructor(private readonly options: AiServiceOptions) {}

  private get fetchImpl(): FetchLike {
    return this.options.fetchImpl ?? ((url, init) => fetch(url, init))
  }

  private provider(settings: AiSettings): AiProvider {
    return settings.provider === 'ollama'
      ? new OllamaProvider(settings.ollamaUrl, this.fetchImpl)
      : new OpenRouterProvider(this.options.secrets.get(), this.fetchImpl)
  }

  /** Ce qui empêche d'utiliser l'IA (code d'erreur) ; null si tout est prêt pour une conversation. */
  private blockedReason(settings: AiSettings, projectEnabled: boolean | null): ErrorCode | null {
    if (!settings.enabled) return 'ai-disabled'
    if (projectEnabled === false) return 'ai-disabled'
    if (isRemote(settings) && !settings.remoteConsent) return 'ai-consent-required'
    if (activeModel(settings) === '') return 'ai-not-configured'
    if (settings.provider === 'openrouter' && this.options.secrets.get() === null) {
      return 'ai-not-configured'
    }
    return null
  }

  private projectEnabled(): boolean | null {
    return this.options.currentSession()?.isAiEnabled() ?? null
  }

  getState(): AiState {
    const settings = this.options.getSettings()
    const projectEnabled = this.projectEnabled()
    return {
      settings,
      key: this.options.secrets.state(),
      projectEnabled,
      remote: isRemote(settings),
      blocked: this.blockedReason(settings, projectEnabled)
    }
  }

  updateSettings(patch: Partial<AiSettings>): AiState {
    const before = this.options.getSettings()
    const next = { ...before, ...patch }
    // Tout changement de destination retire le consentement : il portait sur l'ancienne.
    const destinationChanged =
      next.provider !== before.provider ||
      (next.provider === 'ollama' && next.ollamaUrl !== before.ollamaUrl)
    if (destinationChanged && !('remoteConsent' in patch))
      patch = { ...patch, remoteConsent: false }
    // Couper l'IA interrompt la réponse en cours.
    if (patch.enabled === false) this.cancel()
    this.options.updateSettings(patch)
    return this.getState()
  }

  setKey(key: string): AiState {
    this.options.secrets.set(key)
    return this.getState()
  }

  clearKey(): AiState {
    this.options.secrets.clear()
    return this.getState()
  }

  setProjectEnabled(enabled: boolean): AiState {
    const session = this.options.currentSession()
    if (!session) throw new AppError('no-project')
    session.setAiEnabled(enabled)
    if (!enabled) this.cancel()
    return this.getState()
  }

  /** Modèles du fournisseur choisi (sert aussi de test de connexion). */
  async listModels(): Promise<AiModelInfo[]> {
    const settings = this.options.getSettings()
    if (!settings.enabled) throw new AppError('ai-disabled')
    if (isRemote(settings) && !settings.remoteConsent) throw new AppError('ai-consent-required')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), LIST_TIMEOUT_MS)
    try {
      return await this.provider(settings).listModels(controller.signal)
    } catch (error) {
      if (controller.signal.aborted) throw new AppError('ai-unreachable')
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Lance une réponse en flux et rend la main aussitôt : le texte arrive par `emit`. Les erreurs de
   * préparation (IA coupée, consentement manquant…) sont levées ; celles du réseau, émises.
   */
  startChat(request: AiChatRequest): void {
    this.start(request.requestId, [{ role: 'system', content: SYSTEM_PROMPT }, ...request.messages])
  }

  /**
   * Aide à l'écriture (phase 13b) : reformuler ou enrichir un passage que l'auteur a choisi d'envoyer.
   * Mêmes garde-fous que la conversation ; seuls le passage et la consigne sont transmis, avec les
   * consignes de la tâche (jamais le reste du manuscrit).
   */
  startAssist(request: AiAssistRequest): void {
    this.start(request.requestId, buildAssistMessages(request))
  }

  private start(requestId: string, messages: AiProviderMessage[]): void {
    const settings = this.options.getSettings()
    const session = this.options.currentSession()
    if (!session) throw new AppError('no-project')
    const blocked = this.blockedReason(settings, session.isAiEnabled())
    if (blocked !== null) throw new AppError(blocked)

    this.cancel()
    const controller = new AbortController()
    this.active = { requestId, controller }
    void this.run(requestId, controller, settings, messages)
  }

  private async run(
    requestId: string,
    controller: AbortController,
    settings: AiSettings,
    messages: readonly AiProviderMessage[]
  ): Promise<void> {
    let idle: NodeJS.Timeout | null = null
    const rearm = (): void => {
      if (idle) clearTimeout(idle)
      idle = setTimeout(() => controller.abort(new AppError('ai-unreachable')), IDLE_TIMEOUT_MS)
    }
    const emit = (event: AiStreamEvent): void => {
      // Une réponse annulée ou remplacée ne parle plus.
      if (this.active?.controller === controller) this.options.emit(event)
    }
    try {
      rearm()
      const stream = this.provider(settings).chat({
        model: activeModel(settings),
        messages,
        signal: controller.signal
      })
      for await (const text of stream) {
        rearm()
        emit({ requestId, type: 'delta', text })
      }
      emit({ requestId, type: 'done' })
    } catch (error) {
      if (controller.signal.aborted && !(controller.signal.reason instanceof AppError)) return
      const reason = controller.signal.reason
      const code =
        reason instanceof AppError
          ? reason.code
          : error instanceof AppError
            ? error.code
            : 'ai-failed'
      emit({ requestId, type: 'error', code })
    } finally {
      if (idle) clearTimeout(idle)
      if (this.active?.controller === controller) this.active = null
    }
  }

  /** Interrompt la réponse en cours (sans événement : l'interface sait qu'elle a demandé l'arrêt). */
  cancel(requestId?: string): void {
    if (!this.active) return
    if (requestId !== undefined && this.active.requestId !== requestId) return
    const { controller } = this.active
    this.active = null
    controller.abort()
  }
}

export { IDLE_TIMEOUT_MS, LIST_TIMEOUT_MS }
