// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { AppError } from '@shared/errors'
import type { CheckItem, CheckedItem, GrammarEngineStatus } from '@shared/grammar'
import { ProjectSession } from '../../../src/main/data/project-session'
import { GrammarService } from '../../../src/main/grammar/grammar-service'
import type { GrammarProvider } from '../../../src/main/grammar/provider'
import { registerTmpCleanup, SAMPLE_PROJECT, tmpDir } from '../data/helpers'

registerTmpCleanup()

class FakeProvider implements GrammarProvider {
  status: GrammarEngineStatus = 'idle'
  epoch = 0
  warmed = 0
  dictionary: string[] = []
  rules: string[] = []
  options: Record<string, boolean> = {}
  checked: CheckItem[][] = []

  warmUp(): void {
    this.warmed++
  }
  async check(items: readonly CheckItem[]): Promise<{ epoch: number; results: CheckedItem[] }> {
    this.checked.push([...items])
    return { epoch: this.epoch, results: items.map((i) => ({ key: i.key, issues: [] })) }
  }
  async suggest(word: string): Promise<string[]> {
    return [word]
  }
  async setDictionary(words: readonly string[]): Promise<void> {
    this.dictionary = [...words]
    this.epoch++
  }
  async setIgnoredRules(ids: readonly string[]): Promise<void> {
    this.rules = [...ids]
    this.epoch++
  }
  async setOptions(options: Readonly<Record<string, boolean>>): Promise<void> {
    this.options = { ...options }
    this.epoch++
  }
  async dispose(): Promise<void> {}
}

function setup() {
  const session = ProjectSession.create(tmpDir(), SAMPLE_PROJECT)
  const provider = new FakeProvider()
  let current: ProjectSession | null = session
  const service = new GrammarService(provider, () => current)
  return { session, provider, service, close: () => (current = null) }
}

describe('GrammarService', () => {
  it('charge le dictionnaire et les règles du projet à l’ouverture et démarre le moteur', async () => {
    const { session, provider, service } = setup()
    session.addDictionaryWord('Zarvolk')
    session.ignoreGrammarRule('r1')
    await service.onSessionChange(session)
    expect(provider.dictionary).toEqual(['Zarvolk'])
    expect(provider.rules).toEqual(['r1'])
    expect(provider.warmed).toBe(1)
    session.close()
  })

  it('ne démarre pas le moteur si la correction est coupée pour le projet', async () => {
    const { session, provider, service } = setup()
    session.setGrammarEnabled(false)
    await service.onSessionChange(session)
    expect(provider.warmed).toBe(0)
    session.close()
  })

  it('vide le dictionnaire du moteur à la fermeture du projet', async () => {
    const { session, provider, service } = setup()
    session.addDictionaryWord('Zarvolk')
    await service.onSessionChange(session)
    await service.onSessionChange(null)
    expect(provider.dictionary).toEqual([])
    expect(provider.rules).toEqual([])
    session.close()
  })

  it('ajoute un mot : base du projet puis moteur, et renvoie le nouvel état', async () => {
    const { session, provider, service } = setup()
    const state = await service.addWord('Zarvolk')
    expect(state.words.map((w) => w.word)).toEqual(['Zarvolk'])
    expect(provider.dictionary).toEqual(['Zarvolk'])
    expect(state.epoch).toBe(provider.epoch)
    const removed = await service.removeWord(state.words[0]!.id)
    expect(removed.words).toEqual([])
    expect(provider.dictionary).toEqual([])
    session.close()
  })

  it('ignore puis réactive une règle', async () => {
    const { session, provider, service } = setup()
    expect((await service.ignoreRule('r1')).ignoredRules.map((r) => r.ruleId)).toEqual(['r1'])
    expect(provider.rules).toEqual(['r1'])
    expect((await service.reactivateRule('r1')).ignoredRules).toEqual([])
    expect(provider.rules).toEqual([])
    session.close()
  })

  it('enregistre les réglages de catégories (seuls les écarts) et les transmet au moteur', async () => {
    const { session, provider, service } = setup()
    const state = await service.setOptions({ redon1: true, conj: true, inconnue: true })
    // `conj` est déjà actif par défaut et `inconnue` n'existe pas : écartés.
    expect(state.options).toEqual({ redon1: true })
    expect(provider.options).toEqual({ redon1: true })
    await service.onSessionChange(session)
    expect(provider.options).toEqual({ redon1: true })
    expect((await service.setOptions({})).options).toEqual({})
    session.close()
  })

  it('ne vérifie rien quand la correction est coupée', async () => {
    const { session, provider, service } = setup()
    await service.setEnabled(false)
    const out = await service.check([{ key: 'a', text: 'Je suit' }])
    expect(out.results).toEqual([])
    expect(provider.checked).toHaveLength(0)
    await service.setEnabled(true)
    expect((await service.check([{ key: 'a', text: 'x' }])).results).toHaveLength(1)
    session.close()
  })

  it('n’envoie pas au moteur un paragraphe démesuré', async () => {
    const { session, provider, service } = setup()
    await service.check([{ key: 'a', text: 'x'.repeat(30_000) }])
    expect(provider.checked[0]?.[0]?.text).toBe('')
    session.close()
  })

  it('refuse toute demande sans projet ouvert', async () => {
    const { session, service, close } = setup()
    session.close()
    close()
    await expect(service.check([])).rejects.toBeInstanceOf(AppError)
    expect(() => service.getState()).toThrow(AppError)
  })
})
