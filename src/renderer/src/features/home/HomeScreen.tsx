import { useTranslation } from 'react-i18next'
import { FolderOpen, Plus, Feather } from 'lucide-react'
import { ThemeToggle } from '@renderer/components/ThemeToggle'
import { useUiStore } from '@renderer/store/ui-store'
import './home.css'

export function HomeScreen(): React.JSX.Element {
  const { t } = useTranslation()
  const enterWorkspace = useUiStore((s) => s.enterWorkspace)

  return (
    <main className="home" data-testid="home-screen">
      <header className="home__header">
        <span className="home__brand">
          <Feather size={20} aria-hidden="true" /> {t('app.name')}
        </span>
        <ThemeToggle />
      </header>

      <section className="home__hero">
        <h1 className="home__greeting">{t('home.greeting')}</h1>
        <p className="home__tagline">{t('app.tagline')}</p>
        <div className="home__actions">
          {/* Phase 2 : création et ouverture réelles de projets. */}
          <button type="button" className="btn btn--primary" disabled title={t('common.soon')}>
            <Plus size={18} aria-hidden="true" /> {t('home.newProject')}
          </button>
          <button type="button" className="btn" disabled title={t('common.soon')}>
            <FolderOpen size={18} aria-hidden="true" /> {t('home.openProject')}
          </button>
        </div>
        <p className="home__notice">{t('home.phaseNotice')}</p>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={enterWorkspace}
          data-testid="enter-workspace"
        >
          {t('home.previewWorkspace')}
        </button>
      </section>

      <section className="home__recent" aria-labelledby="recent-title">
        <h2 id="recent-title" className="home__recent-title">
          {t('home.recentTitle')}
        </h2>
        <div className="home__empty">
          <p>{t('home.recentEmpty')}</p>
          <p className="home__empty-hint">{t('home.recentEmptyHint')}</p>
        </div>
      </section>
    </main>
  )
}
