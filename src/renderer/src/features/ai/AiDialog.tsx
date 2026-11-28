import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, Eraser, Send, Square, X } from 'lucide-react'
import { activeModel } from '@shared/ai'
import { useAiStore } from '@renderer/store/ai-store'
import './ai.css'

/** Conversation libre avec l'assistant : seul le texte écrit ici est transmis (le manuscrit n'est pas joint). */
export function AiDialog(): React.JSX.Element | null {
  const { t } = useTranslation()
  const open = useAiStore((s) => s.dialogOpen)
  const state = useAiStore((s) => s.state)
  const messages = useAiStore((s) => s.messages)
  const streaming = useAiStore((s) => s.streaming)
  const errorCode = useAiStore((s) => s.chatErrorCode)
  const host = useAiStore((s) => s.remoteHost())
  const send = useAiStore((s) => s.send)
  const cancel = useAiStore((s) => s.cancel)
  const clearChat = useAiStore((s) => s.clearChat)
  const closeDialog = useAiStore((s) => s.closeDialog)
  const [draft, setDraft] = useState('')
  const [copied, setCopied] = useState<number | null>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // La conversation reste en bas pendant que la réponse arrive.
  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [messages])

  if (!open || !state) return null

  const provider = t(
    state.settings.provider === 'ollama'
      ? 'ai.settings.providerOllama'
      : 'ai.settings.providerOpenrouter'
  ).replace(/\s*\(.*\)$/, '')
  const model = activeModel(state.settings)
  const available = state.blocked === null

  const submit = (): void => {
    if (draft.trim() === '' || streaming || !available) return
    const text = draft
    setDraft('')
    void send(text)
    // Le bouton cliqué devient « Arrêter » : le focus reste dans la fenêtre (Échap continue de marcher).
    inputRef.current?.focus()
  }

  const stop = (): void => {
    void cancel()
    inputRef.current?.focus()
  }

  const copy = async (index: number, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(index)
      setTimeout(() => setCopied((c) => (c === index ? null : c)), 1500)
    } catch {
      /* presse-papiers refusé : rien à faire de plus */
    }
  }

  return (
    <div className="modal__overlay" onMouseDown={closeDialog}>
      <div
        className="modal modal--wide ai-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-dialog-title"
        data-testid="ai-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            closeDialog()
          }
        }}
      >
        <div className="ai-dialog__head">
          <h2 id="ai-dialog-title" className="modal__title">
            {t('ai.dialog.title')}
          </h2>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={closeDialog}
            aria-label={t('ai.dialog.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Indication permanente : qui répond, et où partent les messages. */}
        <p
          className={`ai-dialog__where${host ? ' ai-dialog__where--remote' : ''}`}
          data-testid="ai-where"
        >
          {host
            ? t('ai.dialog.remote', { provider, model, host })
            : t('ai.dialog.local', { provider, model })}
        </p>
        <p className="modal__hint">{t('ai.dialog.scope')}</p>

        <div
          ref={logRef}
          className="ai-dialog__log"
          role="log"
          aria-live="polite"
          aria-label={t('ai.dialog.log')}
          tabIndex={0}
          data-testid="ai-log"
        >
          {messages.length === 0 && <p className="ai-dialog__empty">{t('ai.dialog.empty')}</p>}
          {messages.map((m, i) => (
            <article
              key={i}
              className={`ai-msg ai-msg--${m.role}`}
              data-testid={`ai-msg-${m.role}`}
            >
              <header className="ai-msg__who">
                {m.role === 'user' ? t('ai.dialog.you') : t('ai.dialog.assistant')}
                {m.role === 'assistant' &&
                  m.content !== '' &&
                  !(streaming && i === messages.length - 1) && (
                    <button
                      type="button"
                      className="btn btn--ghost ai-msg__copy"
                      onClick={() => void copy(i, m.content)}
                    >
                      {copied === i ? (
                        <Check size={14} aria-hidden="true" />
                      ) : (
                        <Copy size={14} aria-hidden="true" />
                      )}
                      {copied === i ? t('ai.dialog.copied') : t('ai.dialog.copy')}
                    </button>
                  )}
              </header>
              <p className="ai-msg__text">
                {m.content === '' && streaming ? t('ai.dialog.thinking') : m.content}
                {m.interrupted && <em> {t('ai.dialog.stopped')}</em>}
              </p>
            </article>
          ))}
        </div>

        {errorCode && (
          <p className="settings-result settings-result--bad" role="alert" data-testid="ai-error">
            {t(`errors.${errorCode}`, { defaultValue: t('errors.unknown') })}
          </p>
        )}
        {!available && state.blocked && (
          <p className="settings-result settings-result--bad" role="alert">
            {t(`errors.${state.blocked}`, { defaultValue: t('errors.unknown') })}
          </p>
        )}

        <div className="ai-dialog__compose">
          <label htmlFor="ai-input" className="ai-dialog__label">
            {t('ai.dialog.inputLabel')}
          </label>
          <textarea
            ref={inputRef}
            id="ai-input"
            className="ai-dialog__input"
            rows={3}
            value={draft}
            placeholder={t('ai.dialog.placeholder')}
            disabled={!available}
            data-testid="ai-input"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <div className="modal__actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                clearChat()
                inputRef.current?.focus()
              }}
              disabled={messages.length === 0}
              data-testid="ai-clear"
            >
              <Eraser size={16} aria-hidden="true" />
              {t('ai.dialog.clear')}
            </button>
            {streaming ? (
              <button type="button" className="btn" onClick={stop} data-testid="ai-stop">
                <Square size={16} aria-hidden="true" />
                {t('ai.dialog.stop')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--primary"
                onClick={submit}
                disabled={draft.trim() === '' || !available}
                data-testid="ai-send"
              >
                <Send size={16} aria-hidden="true" />
                {t('ai.dialog.send')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
