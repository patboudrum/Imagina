import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, KeyRound, Trash2 } from 'lucide-react'
import { activeModel, normalizeOllamaUrl, parseApiKey, type AiProviderId } from '@shared/ai'
import { useAiStore } from '@renderer/store/ai-store'
import { useProjectStore } from '@renderer/store/project-store'
import { SettingRow, ToggleRow } from './SettingRow'

const MODEL_LIST_ID = 'set-ai-models'

/** Assistant IA : interrupteurs (global, projet), fournisseur, modèle, consentement, clé d'API. */
export function AiPage(): React.JSX.Element {
  const { t } = useTranslation()
  const ai = useAiStore()
  const hasProject = useProjectStore((s) => s.project !== null)
  const state = ai.state
  const settings = state?.settings
  // Brouillons de saisie (null : le champ montre la valeur enregistrée).
  const [urlDraft, setUrlDraft] = useState<string | null>(null)
  const [urlInvalid, setUrlInvalid] = useState(false)
  const [modelDraft, setModelDraft] = useState<{ provider: string; value: string } | null>(null)
  const [key, setKey] = useState('')
  const [keyInvalid, setKeyInvalid] = useState(false)

  useEffect(() => {
    void ai.load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const provider = settings?.provider
  const savedModel = settings ? activeModel(settings) : ''
  const url = urlDraft ?? settings?.ollamaUrl ?? ''
  const model =
    modelDraft !== null && modelDraft.provider === provider ? modelDraft.value : savedModel

  if (!state || !settings) {
    return (
      <section className="settings-card" aria-labelledby="settings-ai">
        <h2 id="settings-ai" className="settings-card__title">
          {t('ai.settings.title')}
        </h2>
        {ai.errorCode && (
          <p className="settings-result settings-result--bad" role="alert">
            {t(`errors.${ai.errorCode}`, { defaultValue: t('errors.unknown') })}
          </p>
        )}
      </section>
    )
  }

  const host = ai.remoteHost()
  const modelField = provider === 'ollama' ? 'ollamaModel' : 'openrouterModel'
  const commitUrl = (): void => {
    try {
      const clean = normalizeOllamaUrl(url)
      setUrlInvalid(false)
      setUrlDraft(null)
      if (clean !== settings.ollamaUrl) void ai.updateSettings({ ollamaUrl: clean })
    } catch {
      setUrlInvalid(true)
    }
  }
  const commitModel = (value: string): void => {
    const clean = value.trim()
    setModelDraft(null)
    if (clean !== savedModel) void ai.updateSettings({ [modelField]: clean })
  }
  const saveKey = async (): Promise<void> => {
    try {
      const clean = parseApiKey(key)
      setKeyInvalid(false)
      if (await ai.setKey(clean)) setKey('')
    } catch {
      setKeyInvalid(true)
    }
  }

  const statusKey =
    state.blocked === null
      ? 'statusReady'
      : !settings.enabled
        ? 'statusOff'
        : state.projectEnabled === false
          ? 'statusProjectOff'
          : state.blocked === 'ai-consent-required'
            ? 'statusConsent'
            : 'statusConfig'
  const providerLabel = t(
    provider === 'ollama' ? 'ai.settings.providerOllama' : 'ai.settings.providerOpenrouter'
  )

  return (
    <section className="settings-card" aria-labelledby="settings-ai" data-testid="settings-ai">
      <h2 id="settings-ai" className="settings-card__title">
        {t('ai.settings.title')}
      </h2>
      <p className="settings-card__intro">{t('ai.settings.intro')}</p>

      <ToggleRow
        id="set-ai-enabled"
        label={t('ai.settings.enabled')}
        hint={t('ai.settings.enabledHint')}
        checked={settings.enabled}
        testId="settings-ai-enabled"
        onChange={(next) => void ai.updateSettings({ enabled: next })}
      />

      {hasProject ? (
        <ToggleRow
          id="set-ai-project"
          label={t('ai.settings.project')}
          hint={t('ai.settings.projectHint')}
          checked={state.projectEnabled ?? true}
          disabled={!settings.enabled}
          testId="settings-ai-project"
          onChange={(next) => void ai.setProjectEnabled(next)}
        />
      ) : (
        <p className="settings-card__intro">{t('ai.settings.needsProject')}</p>
      )}

      {settings.enabled && (
        <>
          <SettingRow htmlFor="set-ai-provider" label={t('ai.settings.provider')}>
            <select
              id="set-ai-provider"
              value={settings.provider}
              data-testid="settings-ai-provider"
              onChange={(e) => void ai.updateSettings({ provider: e.target.value as AiProviderId })}
            >
              <option value="ollama">{t('ai.settings.providerOllama')}</option>
              <option value="openrouter">{t('ai.settings.providerOpenrouter')}</option>
            </select>
          </SettingRow>

          {provider === 'ollama' && (
            <SettingRow
              htmlFor="set-ai-url"
              label={t('ai.settings.ollamaUrl')}
              hint={urlInvalid ? t('ai.settings.ollamaUrlInvalid') : t('ai.settings.ollamaUrlHint')}
            >
              <input
                id="set-ai-url"
                type="text"
                className="settings-input"
                value={url}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={urlInvalid}
                data-testid="settings-ai-url"
                onChange={(e) => setUrlDraft(e.target.value)}
                onBlur={commitUrl}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitUrl()
                }}
              />
            </SettingRow>
          )}

          {host !== null && (
            <ToggleRow
              id="set-ai-consent"
              label={t('ai.settings.consent', { host })}
              hint={t('ai.settings.consentHint')}
              checked={settings.remoteConsent}
              testId="settings-ai-consent"
              onChange={(next) => void ai.updateSettings({ remoteConsent: next })}
            />
          )}

          {provider === 'openrouter' && (
            <SettingRow
              htmlFor="set-ai-key"
              label={t('ai.settings.key')}
              hint={keyInvalid ? t('ai.settings.keyInvalid') : t('ai.settings.keyHint')}
            >
              <div className="settings-inline">
                <input
                  id="set-ai-key"
                  type="password"
                  className="settings-input"
                  value={key}
                  placeholder={t('ai.settings.keyPlaceholder')}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={keyInvalid}
                  data-testid="settings-ai-key"
                  onChange={(e) => setKey(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveKey()
                  }}
                />
                <button
                  type="button"
                  className="btn"
                  disabled={key.trim() === ''}
                  onClick={() => void saveKey()}
                  data-testid="settings-ai-key-save"
                >
                  <KeyRound size={16} aria-hidden="true" />
                  {t('ai.settings.keySave')}
                </button>
                {state.key.stored && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void ai.clearKey()}
                    data-testid="settings-ai-key-remove"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    {t('ai.settings.keyRemove')}
                  </button>
                )}
              </div>
            </SettingRow>
          )}
          {provider === 'openrouter' && (
            <p
              className={`settings-note${state.key.stored && !state.key.persisted ? ' settings-note--warn' : ''}`}
              data-testid="settings-ai-key-state"
            >
              {state.key.stored
                ? state.key.persisted
                  ? t('ai.settings.keyPersisted')
                  : t('ai.settings.keySession')
                : t('ai.settings.keyNone')}
            </p>
          )}

          <SettingRow
            htmlFor="set-ai-model"
            label={t('ai.settings.model')}
            hint={
              provider === 'openrouter' ? t('ai.settings.freeOnly') : t('ai.settings.modelHint')
            }
          >
            <div className="settings-inline">
              <input
                id="set-ai-model"
                type="text"
                className="settings-input"
                list={MODEL_LIST_ID}
                value={model}
                spellCheck={false}
                autoComplete="off"
                data-testid="settings-ai-model"
                onChange={(e) => setModelDraft({ provider: provider ?? '', value: e.target.value })}
                onBlur={(e) => commitModel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitModel(model)
                }}
              />
              <datalist id={MODEL_LIST_ID}>
                {ai.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.free ? `${m.name} (${t('ai.settings.free')})` : m.name}
                  </option>
                ))}
              </datalist>
              <button
                type="button"
                className="btn"
                disabled={
                  ai.modelsStatus === 'loading' || (host !== null && !settings.remoteConsent)
                }
                onClick={() => void ai.loadModels()}
                data-testid="settings-ai-detect"
              >
                <Download size={16} aria-hidden="true" />
                {ai.modelsStatus === 'loading'
                  ? t('ai.settings.loading')
                  : provider === 'ollama'
                    ? t('ai.settings.detect')
                    : t('ai.settings.loadList')}
              </button>
            </div>
          </SettingRow>
          {ai.modelsStatus === 'ok' && (
            <p className="settings-note" role="status" data-testid="settings-ai-models-result">
              {ai.models.length === 0
                ? t('ai.settings.modelsNone')
                : t('ai.settings.modelsFound', { count: ai.models.length })}
            </p>
          )}
        </>
      )}

      {ai.errorCode && (
        <p
          className="settings-result settings-result--bad"
          role="alert"
          data-testid="settings-ai-error"
        >
          {ai.modelsStatus === 'error'
            ? t('ai.settings.modelsFailed', {
                reason: t(`errors.${ai.errorCode}`, { defaultValue: t('errors.unknown') })
              })
            : t(`errors.${ai.errorCode}`, { defaultValue: t('errors.unknown') })}
        </p>
      )}

      <p
        className={`settings-result${state.blocked === null ? ' settings-result--ok' : ''}`}
        role="status"
        data-testid="settings-ai-status"
      >
        <strong>{t('ai.settings.status')} : </strong>
        {t(`ai.settings.${statusKey}`, { provider: providerLabel, model: activeModel(settings) })}
      </p>
    </section>
  )
}
