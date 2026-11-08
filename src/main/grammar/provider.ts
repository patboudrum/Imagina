import type { CheckItem, CheckedItem, GrammarEngineStatus } from '@shared/grammar'

/**
 * Interface abstraite du correcteur (ADR-003) : l'éditeur et le reste de l'application ne
 * connaissent que ce contrat. Grammalecte en est l'implémentation actuelle ; un autre
 * moteur (LanguageTool, IA…) pourrait la remplacer sans toucher à l'éditeur.
 */
export interface GrammarProvider {
  readonly status: GrammarEngineStatus
  /**
   * Incrémenté à chaque changement qui rend les résultats précédents caducs
   * (dictionnaire, règles ignorées, redémarrage du moteur).
   */
  readonly epoch: number
  /** Démarre le moteur en avance (sans attendre la première vérification). */
  warmUp(): void
  /** Vérifie des paragraphes (asynchrone : ne bloque jamais le processus principal). */
  check(items: readonly CheckItem[]): Promise<{ epoch: number; results: CheckedItem[] }>
  /** Suggestions d'orthographe pour un mot. */
  suggest(word: string): Promise<string[]>
  /** Remplace le dictionnaire personnel. */
  setDictionary(words: readonly string[]): Promise<void>
  /** Remplace les règles ignorées. */
  setIgnoredRules(ruleIds: readonly string[]): Promise<void>
  /** Remplace les réglages de catégories (écarts par rapport aux valeurs par défaut). */
  setOptions(options: Readonly<Record<string, boolean>>): Promise<void>
  /** Arrête le moteur et libère ses ressources. */
  dispose(): Promise<void>
}
