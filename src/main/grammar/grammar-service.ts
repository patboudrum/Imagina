import { AppError } from '@shared/errors'
import {
  MAX_CHECK_ITEMS,
  MAX_CHECK_TEXT_LENGTH,
  type CheckItem,
  type CheckedItem,
  type GrammarState
} from '@shared/grammar'
import type { ProjectSession } from '../data/project-session'
import type { GrammarProvider } from './provider'

/**
 * Relie le correcteur au projet ouvert : dictionnaire personnel et règles ignorées viennent
 * de la base du projet, le réglage « correction active » aussi. Sans dépendance à Electron.
 */
export class GrammarService {
  constructor(
    private readonly provider: GrammarProvider,
    private readonly currentSession: () => ProjectSession | null
  ) {}

  private requireSession(): ProjectSession {
    const session = this.currentSession()
    if (!session) throw new AppError('no-project')
    return session
  }

  /** Appelé à l'ouverture (session) et à la fermeture (null) d'un projet. */
  async onSessionChange(session: ProjectSession | null): Promise<void> {
    if (!session) {
      await this.provider.setDictionary([])
      await this.provider.setIgnoredRules([])
      await this.provider.setOptions({})
      return
    }
    await this.provider.setDictionary(session.listDictionaryWords().map((w) => w.word))
    await this.provider.setIgnoredRules(session.listIgnoredRules().map((r) => r.ruleId))
    await this.provider.setOptions(session.getGrammarOptions())
    // Le moteur démarre pendant que l'auteur ouvre sa première scène.
    if (session.isGrammarEnabled()) this.provider.warmUp()
  }

  getState(): GrammarState {
    const session = this.requireSession()
    return {
      projectEnabled: session.isGrammarEnabled(),
      status: this.provider.status,
      epoch: this.provider.epoch,
      words: session.listDictionaryWords(),
      ignoredRules: session.listIgnoredRules(),
      options: session.getGrammarOptions()
    }
  }

  async setEnabled(enabled: boolean): Promise<GrammarState> {
    const session = this.requireSession()
    session.setGrammarEnabled(enabled)
    if (enabled) this.provider.warmUp()
    return this.getState()
  }

  async check(items: readonly CheckItem[]): Promise<{ epoch: number; results: CheckedItem[] }> {
    const session = this.requireSession()
    if (items.length > MAX_CHECK_ITEMS) throw new AppError('invalid-input')
    if (!session.isGrammarEnabled()) return { epoch: this.provider.epoch, results: [] }
    const safe = items.map((i) => ({
      key: i.key,
      // Les paragraphes démesurés ne sont pas envoyés au moteur.
      text: i.text.length > MAX_CHECK_TEXT_LENGTH ? '' : i.text
    }))
    return this.provider.check(safe)
  }

  async suggest(word: string): Promise<string[]> {
    this.requireSession()
    return this.provider.suggest(word)
  }

  async addWord(word: string): Promise<GrammarState> {
    const session = this.requireSession()
    const words = session.addDictionaryWord(word)
    await this.provider.setDictionary(words.map((w) => w.word))
    return this.getState()
  }

  /** Relit le dictionnaire du projet (les noms du Monde y ont changé). */
  async reloadDictionary(): Promise<void> {
    const session = this.currentSession()
    if (!session) return
    await this.provider.setDictionary(session.listDictionaryWords().map((w) => w.word))
  }

  async removeWord(id: number): Promise<GrammarState> {
    const session = this.requireSession()
    const words = session.removeDictionaryWord(id)
    await this.provider.setDictionary(words.map((w) => w.word))
    return this.getState()
  }

  async ignoreRule(ruleId: string): Promise<GrammarState> {
    const session = this.requireSession()
    const rules = session.ignoreGrammarRule(ruleId)
    await this.provider.setIgnoredRules(rules.map((r) => r.ruleId))
    return this.getState()
  }

  async setOptions(options: Record<string, boolean>): Promise<GrammarState> {
    const session = this.requireSession()
    await this.provider.setOptions(session.setGrammarOptions(options))
    return this.getState()
  }

  async reactivateRule(ruleId: string): Promise<GrammarState> {
    const session = this.requireSession()
    const rules = session.reactivateGrammarRule(ruleId)
    await this.provider.setIgnoredRules(rules.map((r) => r.ruleId))
    return this.getState()
  }
}
