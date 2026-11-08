/**
 * Sons discrets du mode sans distraction, synthétisés (aucun fichier, hors ligne) :
 * un léger « tac » de frappe, un « toc » plus grave pour Entrée, un carillon d'objectif atteint.
 * Le contexte audio n'est créé qu'au premier son (geste de l'utilisateur), jamais avant.
 */

export type SoundKind = 'key' | 'enter' | 'chime'

type AudioContextLike = Pick<
  AudioContext,
  'createBuffer' | 'createBufferSource' | 'createBiquadFilter' | 'createGain' | 'createOscillator'
> & { currentTime: number; destination: AudioNode; state: string; resume: () => Promise<void> }

/** Volume général : volontairement bas, pour accompagner l'écriture sans la couvrir. */
const MASTER_GAIN = 0.12
/** Intervalle minimal entre deux sons de frappe (une frappe très rapide ne doit pas crépiter). */
const MIN_KEY_INTERVAL_S = 0.035

/** Touche qui produit un son : caractère imprimable, Entrée, Retour arrière. Pas de raccourci, pas de composition. */
export function soundForKey(event: {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  isComposing?: boolean
  repeat?: boolean
}): SoundKind | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return null
  if (event.key === 'Enter') return event.repeat ? null : 'enter'
  if (event.key === 'Backspace' || event.key === 'Delete') return 'key'
  return Array.from(event.key).length === 1 ? 'key' : null
}

export class TypingSounds {
  private context: AudioContextLike | null = null
  private noise: AudioBuffer | null = null
  private lastKeyAt = -Infinity

  constructor(private readonly createContext: () => AudioContextLike | null = defaultContext) {}

  play(kind: SoundKind): void {
    const ctx = this.ensureContext()
    if (!ctx) return
    if (kind === 'chime') {
      this.chime(ctx)
      return
    }
    if (ctx.currentTime - this.lastKeyAt < MIN_KEY_INTERVAL_S) return
    this.lastKeyAt = ctx.currentTime
    this.click(ctx, kind === 'enter')
  }

  private ensureContext(): AudioContextLike | null {
    try {
      this.context ??= this.createContext()
      const ctx = this.context
      if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
      return ctx
    } catch {
      return null
    }
  }

  /** Bref bruit filtré : « tac » (aigu, variable) ou « toc » (grave) pour Entrée. */
  private click(ctx: AudioContextLike, low: boolean): void {
    this.noise ??= makeNoise(ctx)
    const source = ctx.createBufferSource()
    source.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = low ? 380 : 1800 + Math.random() * 900
    filter.Q.value = low ? 1.2 : 2.5
    const gain = ctx.createGain()
    const now = ctx.currentTime
    const length = low ? 0.09 : 0.04
    gain.gain.setValueAtTime(MASTER_GAIN * (low ? 1.2 : 0.8 + Math.random() * 0.4), now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length)
    source.connect(filter).connect(gain).connect(ctx.destination)
    source.start(now)
    source.stop(now + length)
  }

  /** Deux notes douces qui montent. */
  private chime(ctx: AudioContextLike): void {
    const now = ctx.currentTime
    for (const [index, frequency] of [659.25, 987.77].entries()) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = frequency
      const gain = ctx.createGain()
      const start = now + index * 0.16
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(MASTER_GAIN, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.95)
    }
  }
}

function makeNoise(ctx: AudioContextLike): AudioBuffer {
  const length = 2048
  const buffer = ctx.createBuffer(1, length, 44_100)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1
  return buffer
}

function defaultContext(): AudioContextLike | null {
  const Ctor =
    typeof AudioContext === 'undefined'
      ? undefined
      : (AudioContext as unknown as new () => AudioContextLike)
  return Ctor ? new Ctor() : null
}
