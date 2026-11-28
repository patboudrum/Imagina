/** Erreurs applicatives transportées par IPC sous forme de codes (traduits côté interface). */

export const ERROR_CODES = [
  'invalid-input',
  'no-project',
  'not-a-project',
  'project-too-new',
  'project-corrupt',
  'already-exists',
  'node-not-found',
  'invalid-hierarchy',
  'status-not-found',
  'tag-not-found',
  'snapshot-not-found',
  'category-not-found',
  'category-not-empty',
  'entity-not-found',
  'research-not-found',
  'folder-not-found',
  'label-exists',
  'nothing-to-merge',
  'limit-reached',
  'search-invalid-pattern',
  'search-timeout',
  'saved-search-not-found',
  'replace-batch-not-found',
  'template-not-found',
  'nothing-to-export',
  'export-failed',
  'import-unreadable',
  'import-empty',
  'import-too-large',
  'import-expired',
  'archive-invalid',
  'archive-unsafe',
  'archive-too-large',
  'disk-full',
  'io-error',
  'grammar-unavailable',
  'ai-disabled',
  'ai-not-configured',
  'ai-consent-required',
  'ai-unreachable',
  'ai-auth',
  'ai-credits',
  'ai-rate-limit',
  'ai-model-missing',
  'ai-failed',
  'unknown'
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]

export class AppError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'AppError'
    this.code = code
  }
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: { code: ErrorCode } }

export function ok<T>(data: T): Result<T> {
  return { ok: true, data }
}

export function fail(code: ErrorCode): Result<never> {
  return { ok: false, error: { code } }
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value)
}
