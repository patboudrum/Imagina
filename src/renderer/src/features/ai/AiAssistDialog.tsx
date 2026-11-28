import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, CornerDownRight, Copy, Replace, RotateCw, Send, Square, X } from 'lucide-react'
import { activeModel, AI_LIMITS } from '@shared/ai'
import { useAiAssistStore } from '@renderer/store/ai-assist-store'
import { useAiStore } from '@renderer/store/ai-store'
import './ai.css'

const formatNumber = (n: number): string => new Intl.NumberFormat('fr-FR').format(n)

/** Codes d'erreur propres à cette fenêtre (les autres sont des codes `ai-…` communs). */
const LOCAL_ERRORS = ['too-long', 'empty', 'empty-source', 'stale']

/**
 * Reformuler la sélection / aider à décrire (phase 13b). Le texte envoyé est affiché avant l'envoi ;
 * la proposition n'est appliquée que sur un geste explicite, et un seul « Annuler » la défait.
 */
export function AiAssistDialog(): React.JSX.Element | null {
  const { t } = useTranslation()
  const store = useAiAssistStore()
  const state = useAiStore((s) => s.state)
  const host = useAiStore((s) => s.remoteHost())
  const [copied, setCopied] = useState(false)
  const sourceRef = useRef<HTMLTextAreaElement>(null)
  const instructionRef = useRef<HTMLInputElement>(null)
  const { open, task } = store

  // À l'ouverture : « décrire » commence par le texte à compléter, « reformuler » par la consigne.
  useEffect(() => {
    if (!open) return
    const el = task === 'describe' ? sourceRef.current : instructionRef.current
    el?.focus()
  }, [open, task])

  if (!open || !state) return null

  const provider = t(
    state.settings.provider === 'ollama'
      ? 'ai.settings.providerOllama'
      : 'ai.settings.providerOpenrouter'
  ).replace(/\s*\(.*\)$/, '')
  const model = activeModel(state.settings)
  const streaming = store.phase === 'streaming'
  const done = store.phase === 'done'
  const hasSelection = store.target !== null && store.target.from < store.target.to
  const canPropose = !streaming && state.blocked === null && store.source.trim() !== ''
  const showProposal = streaming || done || store.proposal !== ''

  const errorText =
    store.errorCode === null
      ? null
      : LOCAL_ERRORS.includes(store.errorCode)
        ? t(`ai.assist.error.${store.errorCode}`, { max: formatNumber(AI_LIMITS.assistTextLength) })
        : t(`errors.${store.errorCode}`, { defaultValue: t('errors.unknown') })

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(store.proposal)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* presse-papiers refusé : rien à faire de plus */
    }
  }

  const submit = (): void => {
    if (canPropose) void store.propose()
  }
  const onCtrlEnter = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="modal__overlay" onMouseDown={store.close}>
      <div
        className="modal modal--wide ai-dialog ai-assist"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-assist-title"
        data-testid="ai-assist"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            store.close()
          }
        }}
      >
        <div className="ai-dialog__head">
          <h2 id="ai-assist-title" className="modal__title">
            {t(task === 'describe' ? 'ai.assist.titleDescribe' : 'ai.assist.titleRephrase')}
          </h2>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={store.close}
            aria-label={t('ai.dialog.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Qui répond, et où part le texte : toujours visible. */}
        <p
          className={`ai-dialog__where${host ? ' ai-dialog__where--remote' : ''}`}
          data-testid="ai-assist-where"
        >
          {host
            ? t('ai.dialog.remote', { provider, model, host })
            : t('ai.dialog.local', { provider, model })}
        </p>
        <p className="modal__hint">{t('ai.assist.scope')}</p>

        <div className="ai-assist__field">
          <label htmlFor="ai-assist-source" className="ai-dialog__label">
            {t(task === 'describe' ? 'ai.assist.sourceDescribe' : 'ai.assist.sourceRephrase')}
          </label>
          <textarea
            ref={sourceRef}
            id="ai-assist-source"
            className="ai-dialog__input ai-assist__source"
            rows={task === 'describe' ? 4 : 5}
            value={store.source}
            readOnly={task === 'rephrase' || streaming}
            placeholder={task === 'describe' ? t('ai.assist.sourcePlaceholder') : undefined}
            data-testid="ai-assist-source"
            onChange={(e) => store.setSource(e.target.value)}
            onKeyDown={onCtrlEnter}
          />
          <p
            className={`ai-assist__count${store.source.length > AI_LIMITS.assistTextLength ? ' ai-assist__count--bad' : ''}`}
          >
            {t('ai.assist.count', {
              used: formatNumber(store.source.length),
              max: formatNumber(AI_LIMITS.assistTextLength)
            })}
          </p>
        </div>

        <div className="ai-assist__field">
          <label htmlFor="ai-assist-instruction" className="ai-dialog__label">
            {t('ai.assist.instruction')}
          </label>
          <input
            ref={instructionRef}
            id="ai-assist-instruction"
            type="text"
            className="ai-dialog__input ai-assist__instruction"
            value={store.instruction}
            maxLength={AI_LIMITS.assistInstructionLength}
            disabled={streaming}
            placeholder={t(
              task === 'describe'
                ? 'ai.assist.instructionDescribe'
                : 'ai.assist.instructionRephrase'
            )}
            data-testid="ai-assist-instruction"
            onChange={(e) => store.setInstruction(e.target.value)}
            onKeyDown={onCtrlEnter}
          />
        </div>

        <div className="modal__actions ai-assist__send">
          {streaming ? (
            <button
              type="button"
              className="btn"
              onClick={() => void store.cancel()}
              data-testid="ai-assist-stop"
            >
              <Square size={16} aria-hidden="true" />
              {t('ai.dialog.stop')}
            </button>
          ) : (
            <button
              type="button"
              className={`btn${done ? '' : ' btn--primary'}`}
              onClick={submit}
              disabled={!canPropose}
              data-testid="ai-assist-propose"
            >
              {done ? (
                <RotateCw size={16} aria-hidden="true" />
              ) : (
                <Send size={16} aria-hidden="true" />
              )}
              {t(done ? 'ai.assist.again' : 'ai.assist.propose')}
            </button>
          )}
        </div>

        {errorText && (
          <p
            className="settings-result settings-result--bad"
            role="alert"
            data-testid="ai-assist-error"
          >
            {errorText}
          </p>
        )}
        {state.blocked && (
          <p className="settings-result settings-result--bad" role="alert">
            {t(`errors.${state.blocked}`, { defaultValue: t('errors.unknown') })}
          </p>
        )}

        {showProposal && (
          <section className="ai-assist__proposal" aria-labelledby="ai-assist-proposal-title">
            <h3 id="ai-assist-proposal-title" className="ai-assist__proposal-title">
              {t('ai.assist.proposal')}
            </h3>
            <p className="ai-assist__text" data-testid="ai-assist-proposal">
              {store.proposal === '' ? t('ai.dialog.thinking') : store.proposal}
            </p>
            <p className="modal__hint" role="status" data-testid="ai-assist-status">
              {streaming ? t('ai.assist.writing') : done ? t('ai.assist.ready') : ''}
            </p>
          </section>
        )}

        <div className="modal__actions ai-assist__actions">
          {done && (
            <>
              {hasSelection && (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => store.apply('replace')}
                  data-testid="ai-assist-replace"
                >
                  <Replace size={16} aria-hidden="true" />
                  {t('ai.assist.replace')}
                </button>
              )}
              <button
                type="button"
                className={`btn${hasSelection ? '' : ' btn--primary'}`}
                onClick={() => store.apply('insert')}
                data-testid="ai-assist-insert"
              >
                <CornerDownRight size={16} aria-hidden="true" />
                {t(hasSelection ? 'ai.assist.insertAfter' : 'ai.assist.insertCursor')}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void copy()}
                data-testid="ai-assist-copy"
              >
                {copied ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Copy size={16} aria-hidden="true" />
                )}
                {copied ? t('ai.dialog.copied') : t('ai.dialog.copy')}
              </button>
            </>
          )}
          <button type="button" className="btn" onClick={store.close} data-testid="ai-assist-close">
            {t(done ? 'ai.assist.reject' : 'ai.assist.close')}
          </button>
        </div>
      </div>
    </div>
  )
}
