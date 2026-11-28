/**
 * IA optionnelle (phase 13) : types et validation pures, partagés entre le processus principal
 * et l'interface. Aucune dépendance à Electron ni au DOM.
 *
 * Principe : l'IA est DÉSACTIVÉE par défaut, désactivable globalement et par projet, et aucune
 * donnée ne part vers un service distant sans consentement explicite.
 */
import { AppError } from './errors'

export const AI_PROVIDER_IDS = ['ollama', 'openrouter'] as const
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number]

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === 'string' && (AI_PROVIDER_IDS as readonly string[]).includes(value)
}

/** Adresse par défaut d'Ollama (127.0.0.1 : « localhost » peut viser ::1, où Ollama n'écoute pas). */
export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'
/** Adresse fixe de l'API OpenRouter (non modifiable : la clé ne doit jamais partir ailleurs). */
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'
export const OPENROUTER_HOST = 'openrouter.ai'

export const AI_LIMITS = {
  /** Longueur maximale d'un nom de modèle. */
  modelLength: 200,
  /** Longueur maximale d'une clé d'API. */
  keyLength: 512,
  /** Nombre maximal de messages d'une conversation envoyée. */
  messages: 40,
  /** Longueur maximale d'un message. */
  messageLength: 20_000,
  /** Longueur totale maximale d'une conversation envoyée. */
  totalLength: 80_000,
  /** Longueur maximale d'une adresse de serveur. */
  urlLength: 200,
  /** Longueur maximale du passage envoyé pour être reformulé ou enrichi (≈ 2 000 mots). */
  assistTextLength: 12_000,
  /** Longueur maximale de la consigne facultative de l'auteur. */
  assistInstructionLength: 300
} as const

/** Réglages de l'IA, communs à tous les projets (fichier `settings.json`). */
export interface AiSettings {
  /** Interrupteur général : faux par défaut, rien n'est contacté tant qu'il est faux. */
  enabled: boolean
  provider: AiProviderId
  ollamaUrl: string
  ollamaModel: string
  openrouterModel: string
  /** L'auteur accepte que ses textes soient envoyés à un service distant (OpenRouter, ou Ollama hors de cet ordinateur). */
  remoteConsent: boolean
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  enabled: false,
  provider: 'ollama',
  ollamaUrl: DEFAULT_OLLAMA_URL,
  ollamaModel: '',
  openrouterModel: '',
  remoteConsent: false
}

/** Rôles d'une conversation envoyée par l'interface (le message « system » est ajouté par le service). */
export type AiRole = 'user' | 'assistant'

export interface AiMessage {
  role: AiRole
  content: string
}

export interface AiChatRequest {
  /** Identifiant choisi par l'interface, répété dans chaque événement de la réponse. */
  requestId: string
  messages: AiMessage[]
}

/** Cas d'usage dans l'éditeur (phase 13b) : reformuler un passage, ou aider à décrire. */
export const AI_ASSIST_TASKS = ['rephrase', 'describe'] as const
export type AiAssistTask = (typeof AI_ASSIST_TASKS)[number]

export function isAssistTask(value: unknown): value is AiAssistTask {
  return typeof value === 'string' && (AI_ASSIST_TASKS as readonly string[]).includes(value)
}

/**
 * Demande d'aide à l'écriture. L'interface ne fournit que la tâche, le passage choisi par l'auteur
 * et sa consigne : les consignes au modèle et la mise en forme du message sont du ressort du service.
 */
export interface AiAssistRequest {
  requestId: string
  task: AiAssistTask
  /** Le passage envoyé (sélection, ou notes de l'auteur pour « décrire »). */
  text: string
  /** Consigne facultative de l'auteur (« plus court », « ton plus sombre »…). */
  instruction: string
}

/** Événement d'une réponse en flux, envoyé par le processus principal. */
export type AiStreamEvent =
  | { requestId: string; type: 'delta'; text: string }
  | { requestId: string; type: 'done' }
  | { requestId: string; type: 'error'; code: string }

export interface AiModelInfo {
  id: string
  name: string
  /** Modèle sans frais (OpenRouter) : indication, jamais une garantie. */
  free: boolean
}

/** Situation de la clé d'API (le contenu de la clé ne quitte jamais le processus principal). */
export interface AiKeyState {
  /** Une clé est connue pour cette session. */
  stored: boolean
  /** Elle est chiffrée sur le disque (sinon : seulement en mémoire, à ressaisir au prochain lancement). */
  persisted: boolean
  /** Le trousseau du système permet de la chiffrer. */
  secureStorage: boolean
}

export interface AiState {
  settings: AiSettings
  key: AiKeyState
  /** Réglage du projet ouvert ; null quand aucun projet n'est ouvert. */
  projectEnabled: boolean | null
  /** Le fournisseur choisi est distant (les textes quittent cet ordinateur). */
  remote: boolean
  /** Code de ce qui empêche d'utiliser l'IA maintenant ; null si tout est prêt. */
  blocked: string | null
}

/** Vrai pour une adresse qui désigne cet ordinateur. */
export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return h === 'localhost' || h === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)
}

/** Adresse d'un serveur Ollama : http(s) seulement, sans identifiants ni chemin ; ramenée à son origine. */
export function normalizeOllamaUrl(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > AI_LIMITS.urlLength) {
    throw new AppError('invalid-input')
  }
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new AppError('invalid-input')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new AppError('invalid-input')
  if (url.username !== '' || url.password !== '') throw new AppError('invalid-input')
  if (url.search !== '' || url.hash !== '') throw new AppError('invalid-input')
  if (url.pathname !== '/' && url.pathname !== '') throw new AppError('invalid-input')
  return url.origin
}

/** Le fournisseur choisi enverrait-il les textes hors de cet ordinateur ? */
export function isRemote(settings: Pick<AiSettings, 'provider' | 'ollamaUrl'>): boolean {
  if (settings.provider === 'openrouter') return true
  try {
    return !isLoopbackHost(new URL(settings.ollamaUrl).hostname)
  } catch {
    return true
  }
}

/** Nom du modèle choisi pour le fournisseur actif ('' si aucun). */
export function activeModel(settings: AiSettings): string {
  return settings.provider === 'ollama' ? settings.ollamaModel : settings.openrouterModel
}

/** Contient un caractère de commande (retour à la ligne, tabulation, NUL…). */
function hasControlChar(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

function modelStrict(value: unknown): string {
  if (typeof value !== 'string' || value.length > AI_LIMITS.modelLength) {
    throw new AppError('invalid-input')
  }
  const clean = value.trim()
  if (hasControlChar(clean)) throw new AppError('invalid-input')
  return clean
}

function modelLoose(value: unknown): string {
  try {
    return modelStrict(value)
  } catch {
    return ''
  }
}

/** Lecture tolérante d'un fichier de réglages : toute valeur invalide retombe sur le défaut. */
export function sanitizeAiSettings(raw: unknown): AiSettings {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_AI_SETTINGS
  let ollamaUrl: string = d.ollamaUrl
  try {
    ollamaUrl = normalizeOllamaUrl(v['ollamaUrl'])
  } catch {
    // adresse absente ou invalide : défaut
  }
  return {
    enabled: v['enabled'] === true,
    provider: isAiProviderId(v['provider']) ? v['provider'] : d.provider,
    ollamaUrl,
    ollamaModel: modelLoose(v['ollamaModel']),
    openrouterModel: modelLoose(v['openrouterModel']),
    remoteConsent: v['remoteConsent'] === true
  }
}

/** Validation stricte d'une modification demandée par l'interface (refus, jamais de correction muette). */
export function parseAiSettingsPatch(raw: unknown): Partial<AiSettings> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new AppError('invalid-input')
  }
  const v = raw as Record<string, unknown>
  const allowed = [
    'enabled',
    'provider',
    'ollamaUrl',
    'ollamaModel',
    'openrouterModel',
    'remoteConsent'
  ]
  if (Object.keys(v).some((k) => !allowed.includes(k))) throw new AppError('invalid-input')
  const patch: Partial<AiSettings> = {}
  for (const flag of ['enabled', 'remoteConsent'] as const) {
    if (flag in v) {
      if (typeof v[flag] !== 'boolean') throw new AppError('invalid-input')
      patch[flag] = v[flag]
    }
  }
  if ('provider' in v) {
    if (!isAiProviderId(v['provider'])) throw new AppError('invalid-input')
    patch.provider = v['provider']
  }
  if ('ollamaUrl' in v) patch.ollamaUrl = normalizeOllamaUrl(v['ollamaUrl'])
  if ('ollamaModel' in v) patch.ollamaModel = modelStrict(v['ollamaModel'])
  if ('openrouterModel' in v) patch.openrouterModel = modelStrict(v['openrouterModel'])
  return patch
}

/** Clé d'API : texte visible sans espace ni retour à la ligne. */
export function parseApiKey(raw: unknown): string {
  if (typeof raw !== 'string') throw new AppError('invalid-input')
  const key = raw.trim()
  if (key.length < 8 || key.length > AI_LIMITS.keyLength || /[^!-~]/.test(key)) {
    throw new AppError('invalid-input')
  }
  return key
}

/** Identifiant de requête choisi par l'interface. */
export function parseRequestId(raw: unknown): string {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(raw)) {
    throw new AppError('invalid-input')
  }
  return raw
}

/** Conversation : alternance libre de messages utilisateur / assistant, bornée, terminée par l'utilisateur. */
export function parseChatRequest(raw: unknown): AiChatRequest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new AppError('invalid-input')
  }
  const v = raw as Record<string, unknown>
  const requestId = parseRequestId(v['requestId'])
  const list = v['messages']
  if (!Array.isArray(list) || list.length === 0 || list.length > AI_LIMITS.messages) {
    throw new AppError('invalid-input')
  }
  let total = 0
  const messages: AiMessage[] = list.map((item) => {
    if (typeof item !== 'object' || item === null) throw new AppError('invalid-input')
    const m = item as Record<string, unknown>
    if (m['role'] !== 'user' && m['role'] !== 'assistant') throw new AppError('invalid-input')
    const content = m['content']
    if (
      typeof content !== 'string' ||
      content.trim().length === 0 ||
      content.length > AI_LIMITS.messageLength
    ) {
      throw new AppError('invalid-input')
    }
    total += content.length
    return { role: m['role'], content }
  })
  if (total > AI_LIMITS.totalLength) throw new AppError('invalid-input')
  if (messages[messages.length - 1]?.role !== 'user') throw new AppError('invalid-input')
  return { requestId, messages }
}

/** Demande d'aide à l'écriture : tâche connue, passage non vide et borné, consigne facultative bornée. */
export function parseAssistRequest(raw: unknown): AiAssistRequest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new AppError('invalid-input')
  }
  const v = raw as Record<string, unknown>
  const allowed = ['requestId', 'task', 'text', 'instruction']
  if (Object.keys(v).some((k) => !allowed.includes(k))) throw new AppError('invalid-input')
  const requestId = parseRequestId(v['requestId'])
  if (!isAssistTask(v['task'])) throw new AppError('invalid-input')
  const text = v['text']
  if (
    typeof text !== 'string' ||
    text.trim().length === 0 ||
    text.length > AI_LIMITS.assistTextLength
  ) {
    throw new AppError('invalid-input')
  }
  const instruction = v['instruction'] ?? ''
  if (typeof instruction !== 'string' || instruction.length > AI_LIMITS.assistInstructionLength) {
    throw new AppError('invalid-input')
  }
  return { requestId, task: v['task'], text, instruction: instruction.trim() }
}
