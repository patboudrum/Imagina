import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArchiveRestore, FolderOpen, Plus, Feather, X, TriangleAlert } from 'lucide-react'
import { ThemeToggle } from '@renderer/components/ThemeToggle'
import { ErrorBanner } from '@renderer/features/project/ErrorBanner'
import { formatDate } from '@renderer/lib/format'
import { useProjectStore } from '@renderer/store/project-store'
import { NewProjectDialog } from './NewProjectDialog'
import './home.css'

export function HomeScreen(): React.JSX.Element {
  const { t } = useTranslation()
  const recent = useProjectStore((s) => s.recent)
  const busy = useProjectStore((s) => s.busy)
  const loadRecent = useProjectStore((s) => s.loadRecent)
  const openProject = useProjectStore((s) => s.openProject)
  const restoreArchive = useProjectStore((s) => s.restoreArchive)
  const forgetRecent = useProjectStore((s) => s.forgetRecent)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    void loadRecent()
  }, [loadRecent])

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
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            onClick={() => setCreating(true)}
            data-testid="new-project"
          >
            <Plus size={18} aria-hidden="true" /> {t('home.newProject')}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void openProject()}
            data-testid="open-project"
          >
            <FolderOpen size={18} aria-hidden="true" /> {t('home.openProject')}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void restoreArchive()}
            title={t('home.restoreHint')}
            data-testid="restore-archive"
          >
            <ArchiveRestore size={18} aria-hidden="true" /> {t('home.restoreArchive')}
          </button>
        </div>
        <ErrorBanner />
      </section>

      <section className="home__recent" aria-labelledby="recent-title">
        <h2 id="recent-title" className="home__recent-title">
          {t('home.recentTitle')}
        </h2>
        {recent.length === 0 ? (
          <div className="home__empty">
            <p>{t('home.recentEmpty')}</p>
            <p className="home__empty-hint">{t('home.recentEmptyHint')}</p>
          </div>
        ) : (
          <ul className="recent-list" data-testid="recent-list">
            {recent.map((project) => (
              <li key={project.path} className="recent-item">
                <button
                  type="button"
                  className="recent-item__open"
                  disabled={busy || !project.exists}
                  onClick={() => void openProject(project.path)}
                >
                  <span className="recent-item__title">{project.title}</span>
                  <span className="recent-item__meta">
                    {project.author ? `${project.author} · ` : ''}
                    {t('home.openedOn', { date: formatDate(project.openedAt) })}
                  </span>
                  <span className="recent-item__path">{project.path}</span>
                  {!project.exists && (
                    <span className="recent-item__missing">
                      <TriangleAlert size={14} aria-hidden="true" /> {t('home.missing')}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost recent-item__forget"
                  onClick={() => void forgetRecent(project.path)}
                  aria-label={t('home.forget', { title: project.title })}
                  title={t('home.forget', { title: project.title })}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {creating && <NewProjectDialog onClose={() => setCreating(false)} />}
    </main>
  )
}
