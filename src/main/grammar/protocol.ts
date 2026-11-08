import type { CheckItem, CheckedItem } from '@shared/grammar'

/** Messages échangés entre le processus principal et le worker du correcteur. */

export interface WorkerData {
  vendorDir: string
}

export type WorkerRequest =
  | { id: number; type: 'check'; items: CheckItem[] }
  | { id: number; type: 'suggest'; word: string }
  | { id: number; type: 'set-dictionary'; words: string[] }
  | { id: number; type: 'set-ignored-rules'; ruleIds: string[] }
  | { id: number; type: 'set-options'; options: Record<string, boolean> }

export type WorkerResponse =
  | { type: 'ready'; version: string }
  | { type: 'load-failed'; message: string }
  | { id: number; type: 'result'; result: CheckedItem[] | string[] | number | null }
  | { id: number; type: 'error'; message: string }

/** Requête sans son identifiant (ajouté à l'envoi). */
export type WorkerRequestBody = WorkerRequest extends infer R
  ? R extends { id: number }
    ? Omit<R, 'id'>
    : never
  : never
