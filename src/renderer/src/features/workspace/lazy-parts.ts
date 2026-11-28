import { deferred } from '@renderer/lib/deferred'

// Parties de l'espace de travail chargées à la demande (phase 12c, ADR-021).
// Chaque module n'est lu qu'à la première ouverture de la section ou de la fenêtre concernée.
export const WorldNav = deferred(() =>
  import('@renderer/features/world/WorldNav').then((m) => ({ default: m.WorldNav }))
)
export const WorldStage = deferred(() =>
  import('@renderer/features/world/WorldStage').then((m) => ({ default: m.WorldStage }))
)
export const EntityInspector = deferred(() =>
  import('@renderer/features/world/EntityInspector').then((m) => ({ default: m.EntityInspector }))
)
export const ResearchNav = deferred(() =>
  import('@renderer/features/research/ResearchNav').then((m) => ({ default: m.ResearchNav }))
)
export const ResearchStage = deferred(() =>
  import('@renderer/features/research/ResearchStage').then((m) => ({ default: m.ResearchStage }))
)
export const ResearchInspector = deferred(() =>
  import('@renderer/features/research/ResearchInspector').then((m) => ({
    default: m.ResearchInspector
  }))
)
export const StatsNav = deferred(() =>
  import('@renderer/features/stats/StatsNav').then((m) => ({ default: m.StatsNav }))
)
export const StatsStage = deferred(() =>
  import('@renderer/features/stats/StatsStage').then((m) => ({ default: m.StatsStage }))
)
export const ExportNav = deferred(() =>
  import('@renderer/features/export/ExportNav').then((m) => ({ default: m.ExportNav }))
)
export const ExportStage = deferred(() =>
  import('@renderer/features/export/ExportStage').then((m) => ({ default: m.ExportStage }))
)
export const SettingsNav = deferred(() =>
  import('@renderer/features/settings/SettingsNav').then((m) => ({ default: m.SettingsNav }))
)
export const SettingsStage = deferred(() =>
  import('@renderer/features/settings/SettingsStage').then((m) => ({ default: m.SettingsStage }))
)
export const SearchPanel = deferred(() =>
  import('@renderer/features/search/SearchPanel').then((m) => ({ default: m.SearchPanel }))
)
export const ImportDialog = deferred(() =>
  import('@renderer/features/import/ImportDialog').then((m) => ({ default: m.ImportDialog }))
)
export const GrammarDialog = deferred(() =>
  import('@renderer/features/editor/GrammarDialog').then((m) => ({ default: m.GrammarDialog }))
)
export const AiDialog = deferred(() =>
  import('@renderer/features/ai/AiDialog').then((m) => ({ default: m.AiDialog }))
)
export const AiAssistDialog = deferred(() =>
  import('@renderer/features/ai/AiAssistDialog').then((m) => ({ default: m.AiAssistDialog }))
)
export const FocusBar = deferred(() =>
  import('@renderer/features/focus/FocusBar').then((m) => ({ default: m.FocusBar }))
)
export const FocusHud = deferred(() =>
  import('@renderer/features/focus/FocusHud').then((m) => ({ default: m.FocusHud }))
)
