// @vitest-environment node
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkerRequest, WorkerResponse } from '../../../src/main/grammar/protocol'
import { WorkerGrammarProvider, type WorkerLike } from '../../../src/main/grammar/worker-provider'

/** Faux worker : enregistre les requêtes et répond selon un petit scénario. */
class FakeWorker extends EventEmitter implements WorkerLike {
  sent: WorkerRequest[] = []
  terminated = false
  autoReply = true

  postMessage(message: WorkerRequest): void {
    this.sent.push(message)
    if (!this.autoReply) return
    queueMicrotask(() => {
      switch (message.type) {
        case 'check':
          this.reply({
            id: message.id,
            type: 'result',
            result: message.items.map((i) => ({ key: i.key, issues: [] }))
          })
          break
        case 'suggest':
          this.reply({ id: message.id, type: 'result', result: [message.word + '!'] })
          break
        default:
          this.reply({ id: message.id, type: 'result', result: null })
      }
    })
  }

  reply(message: WorkerResponse): void {
    this.emit('message', message)
  }

  ready(): void {
    this.reply({ type: 'ready', version: '2.3.0' })
  }

  async terminate(): Promise<number> {
    this.terminated = true
    return 0
  }
}

let workers: FakeWorker[]
function makeProvider(extra: Partial<ConstructorParameters<typeof WorkerGrammarProvider>[0]> = {}) {
  return new WorkerGrammarProvider({
    createWorker: () => {
      const w = new FakeWorker()
      workers.push(w)
      return w
    },
    ...extra
  })
}

beforeEach(() => {
  workers = []
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('WorkerGrammarProvider', () => {
  it('démarre paresseusement, au premier appel', async () => {
    const provider = makeProvider()
    expect(provider.status).toBe('idle')
    expect(workers).toHaveLength(0)
    const pending = provider.check([{ key: 'a', text: 'Bonjour' }])
    expect(provider.status).toBe('loading')
    workers[0]?.ready()
    const { results } = await pending
    expect(provider.status).toBe('ready')
    expect(provider.version).toBe('2.3.0')
    expect(results).toEqual([{ key: 'a', issues: [] }])
  })

  it('warmUp démarre le moteur sans requête', () => {
    const provider = makeProvider()
    provider.warmUp()
    expect(workers).toHaveLength(1)
    expect(provider.status).toBe('loading')
  })

  it('associe chaque réponse à sa requête', async () => {
    const provider = makeProvider()
    const [a, b] = await Promise.all([provider.suggest('un'), provider.suggest('deux')])
    expect(a).toEqual(['un!'])
    expect(b).toEqual(['deux!'])
  })

  it("n'envoie pas le dictionnaire à un moteur non démarré, mais le lui donne au démarrage", async () => {
    const provider = makeProvider()
    await provider.setDictionary(['Xyzqorn'])
    await provider.setIgnoredRules(['regle'])
    expect(workers).toHaveLength(0)
    await provider.check([{ key: 'a', text: 'x' }])
    const types = workers[0]?.sent.map((m) => m.type)
    // L'état initial passe avant la première vérification.
    expect(types).toEqual(['set-dictionary', 'set-ignored-rules', 'check'])
  })

  it('incrémente l’époque à chaque changement de dictionnaire ou de règles', async () => {
    const provider = makeProvider()
    const e0 = provider.epoch
    await provider.setDictionary(['a'])
    await provider.setIgnoredRules(['r'])
    expect(provider.epoch).toBe(e0 + 2)
  })

  it('rejoue aussi les réglages de catégories au démarrage', async () => {
    const provider = makeProvider()
    await provider.setOptions({ redon1: true })
    await provider.check([{ key: 'a', text: 'x' }])
    expect(workers[0]?.sent.map((m) => m.type)).toEqual(['set-options', 'check'])
    expect(workers[0]?.sent[0]).toMatchObject({ options: { redon1: true } })
  })

  it("étiquette un résultat avec l'époque relevée avant l'envoi (résultat périmé reconnaissable)", async () => {
    const provider = makeProvider()
    provider.warmUp()
    workers[0]!.autoReply = false
    const before = provider.epoch
    const pending = provider.check([{ key: 'a', text: 'x' }])
    void provider.setDictionary(['Nouveau']) // change l'époque pendant la vérification
    const id = workers[0]!.sent.find((m) => m.type === 'check')!.id
    workers[0]!.reply({ id, type: 'result', result: [{ key: 'a', issues: [] }] })
    const out = await pending
    expect(out.epoch).toBe(before)
    expect(provider.epoch).toBeGreaterThan(before)
  })

  it('transmet un changement de dictionnaire au moteur déjà démarré', async () => {
    const provider = makeProvider()
    await provider.check([])
    await provider.setDictionary(['Aldéran'])
    expect(workers[0]?.sent.at(-1)).toMatchObject({ type: 'set-dictionary', words: ['Aldéran'] })
  })

  it("rejette les requêtes en cours quand le moteur s'arrête, puis redémarre à la demande", async () => {
    const p = makeProvider()
    await p.setDictionary(['Xyzqorn'])
    const pending = p.check([{ key: 'a', text: 'x' }])
    const epoch = p.epoch
    workers[0]!.autoReply = false
    workers[0]!.emit('exit', 1)
    await expect(pending).rejects.toMatchObject({ code: 'grammar-unavailable' })
    expect(p.status).toBe('idle')
    expect(p.epoch).toBeGreaterThan(epoch)

    // Nouvelle demande : un nouveau moteur démarre et reçoit de nouveau le dictionnaire.
    const again = p.check([{ key: 'b', text: 'y' }])
    expect(workers).toHaveLength(2)
    await again
    expect(workers[1]?.sent.map((m) => m.type)).toEqual(['set-dictionary', 'check'])
  })

  it('renonce après plusieurs plantages rapprochés, jusqu’à retry()', async () => {
    let now = 1000
    const provider = makeProvider({ now: () => now, maxCrashes: 3, crashWindowMs: 60_000 })
    for (let i = 0; i < 3; i++) {
      const pending = provider.check([{ key: 'a', text: 'x' }]).catch(() => undefined)
      workers.at(-1)!.emit('error', new Error('boum'))
      await pending
      now += 1000
    }
    expect(provider.status).toBe('failed')
    await expect(provider.check([])).rejects.toMatchObject({ code: 'grammar-unavailable' })
    const count = workers.length
    provider.retry()
    expect(provider.status).toBe('idle')
    await provider.check([])
    expect(workers).toHaveLength(count + 1)
  })

  it('des plantages espacés ne font pas renoncer', async () => {
    let now = 0
    const provider = makeProvider({ now: () => now, maxCrashes: 2, crashWindowMs: 1000 })
    for (let i = 0; i < 4; i++) {
      const pending = provider.check([{ key: 'a', text: 'x' }]).catch(() => undefined)
      workers.at(-1)!.emit('exit', 1)
      await pending
      now += 5000
    }
    expect(provider.status).toBe('idle')
  })

  it('un échec de chargement ne relance pas le moteur en boucle', async () => {
    const provider = makeProvider()
    const pending = provider.check([{ key: 'a', text: 'x' }]).catch((e) => e)
    workers[0]!.autoReply = false
    workers[0]!.reply({ type: 'load-failed', message: 'fichier absent' })
    workers[0]!.emit('exit', 1)
    expect(await pending).toMatchObject({ code: 'grammar-unavailable' })
    expect(provider.status).toBe('failed')
    await expect(provider.suggest('x')).rejects.toMatchObject({ code: 'grammar-unavailable' })
    expect(workers).toHaveLength(1)
  })

  it('relance un moteur qui ne répond plus (délai dépassé)', async () => {
    vi.useFakeTimers()
    const provider = makeProvider({ requestTimeoutMs: 5000 })
    provider.warmUp()
    workers[0]!.autoReply = false
    const pending = provider.check([{ key: 'a', text: 'x' }]).catch((e) => e)
    await vi.advanceTimersByTimeAsync(5001)
    expect(await pending).toMatchObject({ code: 'grammar-unavailable' })
    expect(workers[0]?.terminated).toBe(true)
    expect(provider.status).toBe('idle')
  })

  it('transmet une erreur du moteur sans le considérer comme planté', async () => {
    const provider = makeProvider()
    provider.warmUp()
    workers[0]!.autoReply = false
    const pending = provider.suggest('x')
    const id = workers[0]!.sent.at(-1)!.id
    workers[0]!.reply({ id, type: 'error', message: 'oups' })
    await expect(pending).rejects.toThrow('oups')
    expect(provider.status).not.toBe('failed')
  })

  it('ignore les messages d’un ancien moteur', async () => {
    const provider = makeProvider()
    provider.warmUp()
    const old = workers[0]!
    old.emit('exit', 1)
    provider.warmUp()
    const current = workers[1]!
    old.ready()
    expect(provider.status).toBe('loading')
    current.ready()
    expect(provider.status).toBe('ready')
  })

  it('dispose arrête le moteur et refuse les demandes suivantes', async () => {
    const provider = makeProvider()
    provider.warmUp()
    await provider.dispose()
    expect(workers[0]?.terminated).toBe(true)
    await expect(provider.check([])).rejects.toMatchObject({ code: 'grammar-unavailable' })
  })
})
