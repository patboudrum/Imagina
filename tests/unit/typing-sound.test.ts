import { describe, expect, it, vi } from 'vitest'
import { soundForKey, TypingSounds } from '@renderer/features/focus/typing-sound'

const key = (k: string, extra: Record<string, boolean> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...extra
})

describe('touches qui font du bruit', () => {
  it('caractères imprimables et effacement : « tac » ; Entrée : « toc »', () => {
    expect(soundForKey(key('a'))).toBe('key')
    expect(soundForKey(key(' '))).toBe('key')
    expect(soundForKey(key('é'))).toBe('key')
    expect(soundForKey(key('Backspace'))).toBe('key')
    expect(soundForKey(key('Enter'))).toBe('enter')
  })

  it('aucun son pour les raccourcis, les touches de navigation, la composition ni la répétition d’Entrée', () => {
    expect(soundForKey(key('s', { ctrlKey: true }))).toBeNull()
    expect(soundForKey(key('c', { metaKey: true }))).toBeNull()
    expect(soundForKey(key('ArrowLeft'))).toBeNull()
    expect(soundForKey(key('Shift'))).toBeNull()
    expect(soundForKey(key('F11'))).toBeNull()
    expect(soundForKey(key('a', { isComposing: true }))).toBeNull()
    expect(soundForKey(key('Enter', { repeat: true }))).toBeNull()
  })
})

function fakeContext() {
  const node = () => {
    const n: Record<string, unknown> = {
      connect: vi.fn(() => n),
      start: vi.fn(),
      stop: vi.fn(),
      frequency: { value: 0 },
      Q: { value: 0 },
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn()
      }
    }
    return n
  }
  const ctx = {
    currentTime: 0,
    state: 'running',
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createBuffer: vi.fn(() => ({ getChannelData: () => new Float32Array(2048) })),
    createBufferSource: vi.fn(node),
    createBiquadFilter: vi.fn(node),
    createGain: vi.fn(node),
    createOscillator: vi.fn(node)
  }
  return ctx
}

describe('synthèse des sons', () => {
  it('ne crée le contexte audio qu’au premier son', () => {
    const create = vi.fn(() => fakeContext())
    const sounds = new TypingSounds(create as never)
    expect(create).not.toHaveBeenCalled()
    sounds.play('key')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('limite la cadence des sons de frappe', () => {
    const ctx = fakeContext()
    const sounds = new TypingSounds(() => ctx as never)
    sounds.play('key')
    ctx.currentTime = 0.01
    sounds.play('key')
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(1)
    ctx.currentTime = 0.2
    sounds.play('enter')
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(2)
  })

  it('le carillon joue deux notes', () => {
    const ctx = fakeContext()
    new TypingSounds(() => ctx as never).play('chime')
    expect(ctx.createOscillator).toHaveBeenCalledTimes(2)
  })

  it('reprend un contexte suspendu et reste muet sans audio disponible', () => {
    const ctx = fakeContext()
    ctx.state = 'suspended'
    new TypingSounds(() => ctx as never).play('key')
    expect(ctx.resume).toHaveBeenCalled()
    expect(() => new TypingSounds(() => null).play('key')).not.toThrow()
    expect(() =>
      new TypingSounds(() => {
        throw new Error('pas d’audio')
      }).play('key')
    ).not.toThrow()
  })
})
