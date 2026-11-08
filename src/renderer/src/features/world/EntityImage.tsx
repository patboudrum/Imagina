import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ImagePlus, Trash2, User } from 'lucide-react'
import type { EntitySummary } from '@shared/world'
import { AppError } from '@shared/errors'
import { api, unwrap } from '@renderer/lib/api'
import { useWorldStore } from '@renderer/store/world-store'

/** Image de la fiche (portrait, carte…), copiée dans le projet. */
export function EntityImage({ entity }: { entity: EntitySummary }): React.JSX.Element {
  const { t } = useTranslation()
  const applySummary = useWorldStore((s) => s.applySummary)
  const [loaded, setLoaded] = useState<{ key: string; url: string | null } | null>(null)
  const [error, setError] = useState(false)
  // L'image est relue quand elle change (la date de mise à jour de la fiche change avec elle).
  const key = `${entity.id}-${entity.updatedAt}`
  const url = entity.hasImage && loaded?.key === key ? loaded.url : null

  useEffect(() => {
    if (!entity.hasImage) return
    let cancelled = false
    void api()
      .world.image(entity.id)
      .then((result) => {
        if (!cancelled) setLoaded({ key, url: unwrap(result) })
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, url: null })
      })
    return () => {
      cancelled = true
    }
  }, [entity.id, entity.hasImage, key])

  const run = async (call: () => Promise<EntitySummary | null>): Promise<void> => {
    try {
      const summary = await call()
      if (summary) applySummary(summary)
      setError(false)
    } catch (e) {
      // Un fichier refusé (format, taille) se corrige tout de suite : message local.
      if (e instanceof AppError && e.code === 'invalid-input') setError(true)
      else useWorldStore.setState({ errorCode: e instanceof AppError ? e.code : 'unknown' })
    }
  }

  return (
    <div className="entity-image">
      <div className="entity-image__frame" data-testid="entity-image">
        {url ? (
          <img src={url} alt={t('world.image.alt', { name: entity.name })} />
        ) : (
          <User size={40} strokeWidth={1.25} aria-hidden="true" />
        )}
      </div>
      <div className="entity-image__actions">
        <button
          type="button"
          className="btn btn--ghost"
          data-testid="entity-image-choose"
          onClick={() => void run(async () => unwrap(await api().world.chooseImage(entity.id)))}
        >
          <ImagePlus size={16} aria-hidden="true" />
          {entity.hasImage ? t('world.image.replace') : t('world.image.choose')}
        </button>
        {entity.hasImage && (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => void run(async () => unwrap(await api().world.clearImage(entity.id)))}
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('world.image.remove')}
          </button>
        )}
      </div>
      {error && (
        <p className="field__error" role="alert">
          {t('world.image.invalid')}
        </p>
      )}
    </div>
  )
}
