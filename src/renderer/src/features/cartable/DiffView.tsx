import { useTranslation } from 'react-i18next'
import type { ParagraphDiff } from '@shared/text-diff'

/** Affichage d'une comparaison : paragraphes ajoutés, retirés ou modifiés (mots marqués). */
export function DiffView({ diff }: { diff: readonly ParagraphDiff[] }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="diff" data-testid="diff-view">
      {diff.map((d, i) => {
        if (d.kind === 'change' && d.words) {
          return (
            <p key={i} className="diff__line diff__line--change">
              {d.words.map((w, j) =>
                w.kind === 'same' ? (
                  <span key={j}>{w.value}</span>
                ) : w.kind === 'add' ? (
                  <ins key={j} className="diff__add">
                    {w.value}
                  </ins>
                ) : (
                  <del key={j} className="diff__remove">
                    {w.value}
                  </del>
                )
              )}
            </p>
          )
        }
        if (d.kind === 'add') {
          return (
            <p key={i} className="diff__line diff__line--add">
              <span className="sr-only">{t('snapshots.added')} : </span>
              <ins className="diff__add">{d.text}</ins>
            </p>
          )
        }
        if (d.kind === 'remove') {
          return (
            <p key={i} className="diff__line diff__line--remove">
              <span className="sr-only">{t('snapshots.removed')} : </span>
              <del className="diff__remove">{d.text}</del>
            </p>
          )
        }
        return (
          <p key={i} className="diff__line">
            {d.text}
          </p>
        )
      })}
    </div>
  )
}
