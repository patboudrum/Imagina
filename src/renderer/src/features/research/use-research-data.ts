import { useEffect, useState } from 'react'
import { AppError, type ErrorCode } from '@shared/errors'
import type { ResearchDetail, ResearchFileData, ResearchPreview } from '@shared/research'
import { api, unwrap } from '@renderer/lib/api'

export type Loaded<T> =
  { state: 'loading' } | { state: 'error'; code: ErrorCode } | { state: 'ready'; value: T }

/**
 * Charge une donnée d'un document à la demande (fichier, aperçu, texte). Le résultat d'un
 * document précédent n'est jamais affiché pour le suivant, et une réponse tardive est ignorée.
 * `version` relance le chargement quand le document a été modifié ailleurs.
 */
function useLoaded<T>(id: number, version: string, load: (id: number) => Promise<T>): Loaded<T> {
  const [result, setResult] = useState<{ id: number; version: string; value: Loaded<T> } | null>(
    null
  )
  useEffect(() => {
    let cancelled = false
    load(id).then(
      (value) => {
        if (!cancelled) setResult({ id, version, value: { state: 'ready', value } })
      },
      (error: unknown) => {
        if (!cancelled) {
          const code = error instanceof AppError ? error.code : 'unknown'
          setResult({ id, version, value: { state: 'error', code } })
        }
      }
    )
    return () => {
      cancelled = true
    }
    // `load` est une fonction stable définie à l'extérieur du composant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, version])
  return result && result.id === id && result.version === version
    ? result.value
    : { state: 'loading' }
}

export function useResearchFile(id: number): Loaded<ResearchFileData> {
  return useLoaded(id, '', async (itemId) => unwrap(await api().research.file(itemId)))
}

export function useResearchPreview(id: number): Loaded<ResearchPreview> {
  return useLoaded(id, '', async (itemId) => unwrap(await api().research.preview(itemId)))
}

export function useResearchDetail(id: number, version: string): Loaded<ResearchDetail> {
  return useLoaded(id, version, async (itemId) => unwrap(await api().research.get(itemId)))
}
