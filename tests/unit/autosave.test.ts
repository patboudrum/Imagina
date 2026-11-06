import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Autosaver, type SaveStatus } from '@renderer/lib/autosave'

function deferred(): { promise: Promise<void>; resolve: () => void; reject: () => void } {
  let resolve!: () => void
  let reject!: () => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('Autosaver', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('regroupe les frappes rapprochées en un seul enregistrement (dernière valeur)', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const statuses: SaveStatus[] = []
    const saver = new Autosaver({ save, onStatus: (s) => statuses.push(s), delayMs: 800 })
    saver.schedule('a')
    await vi.advanceTimersByTimeAsync(500)
    saver.schedule('ab')
    await vi.advanceTimersByTimeAsync(500)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(400)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('ab')
    expect(statuses).toEqual(['dirty', 'saving', 'saved'])
  })

  it('enregistre au plus tard après maxWait pendant une frappe continue', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const saver = new Autosaver({ save, delayMs: 800, maxWaitMs: 3000 })
    for (let i = 0; i < 10; i++) {
      saver.schedule(`v${i}`)
      await vi.advanceTimersByTimeAsync(500) // jamais 800 ms sans frappe
    }
    expect(save).toHaveBeenCalled()
  })

  it('flush() enregistre immédiatement et attend la fin', async () => {
    const d = deferred()
    const save = vi.fn().mockReturnValue(d.promise)
    const saver = new Autosaver({ save })
    saver.schedule('texte')
    let done = false
    const flushing = saver.flush().then(() => (done = true))
    await Promise.resolve()
    expect(save).toHaveBeenCalledWith('texte')
    expect(done).toBe(false)
    d.resolve()
    await flushing
    expect(done).toBe(true)
    expect(saver.hasPending).toBe(false)
  })

  it("n'écrase pas une valeur plus récente arrivée pendant l'écriture", async () => {
    const first = deferred()
    const save = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined)
    const saver = new Autosaver({ save, delayMs: 100 })
    saver.schedule('v1')
    await vi.advanceTimersByTimeAsync(100)
    saver.schedule('v2') // arrive pendant l'écriture de v1
    first.resolve()
    await vi.advanceTimersByTimeAsync(100)
    expect(save).toHaveBeenNthCalledWith(1, 'v1')
    expect(save).toHaveBeenNthCalledWith(2, 'v2')
    expect(saver.status).toBe('saved')
  })

  it('conserve la valeur et réessaie après un échec', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('disque plein'))
      .mockResolvedValue(undefined)
    const statuses: SaveStatus[] = []
    const saver = new Autosaver({
      save,
      onStatus: (s) => statuses.push(s),
      delayMs: 100,
      retryMs: 1000
    })
    saver.schedule('important')
    await vi.advanceTimersByTimeAsync(100)
    expect(saver.status).toBe('error')
    expect(saver.hasPending).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith('important')
    expect(saver.status).toBe('saved')
    expect(statuses).toContain('error')
  })

  it('dispose() arrête les temporisateurs', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const saver = new Autosaver({ save, delayMs: 100 })
    saver.schedule('x')
    saver.dispose()
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).not.toHaveBeenCalled()
  })
})
