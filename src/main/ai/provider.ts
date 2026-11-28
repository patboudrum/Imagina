import type { AiModelInfo, AiProviderId } from '@shared/ai'

/** Message transmis au modèle (le message « system » est ajouté par le service). */
export interface AiProviderMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AiChatOptions {
  model: string
  messages: readonly AiProviderMessage[]
  signal: AbortSignal
}

/**
 * Fournisseur d'IA : interface abstraite (ADR-022). Un fournisseur ne connaît ni le projet ni les
 * réglages ; il traduit une conversation en appel réseau et renvoie la réponse morceau par morceau.
 * Les erreurs sont des `AppError` (codes `ai-*`).
 */
export interface AiProvider {
  readonly id: AiProviderId
  /** Modèles proposés par le service. */
  listModels(signal: AbortSignal): Promise<AiModelInfo[]>
  /** Réponse en flux : chaque valeur est un morceau de texte à ajouter à la suite. */
  chat(options: AiChatOptions): AsyncGenerator<string, void, void>
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>
