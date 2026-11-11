import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { AppError, type ErrorCode } from '@shared/errors'
import {
  BUILTIN_TEMPLATES,
  DEFAULT_OPTIONS,
  isPlainFormat,
  optionsToTemplate,
  type ArchiveResult,
  type CoverInfo,
  type ExportContent,
  type ExportFormat,
  type ExportMode,
  type ExportOptions,
  type ExportPreview,
  type ExportResult,
  type ExportScope,
  type ExportStyle,
  type ExportTemplate
} from '@shared/export'
import { readTemplateOptions } from '@shared/export-validation'
import { api, unwrap } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'

export type ExportBusy = 'export' | 'archive' | null

/** Ce qui vient de se passer, affiché sous les boutons (jamais un état d'erreur persistant). */
export type ExportOutcome =
  | { kind: 'export'; result: ExportResult }
  | { kind: 'archive'; result: ArchiveResult }
  | { kind: 'saved-template'; name: string }

export interface ExportState {
  options: ExportOptions
  templates: ExportTemplate[]
  cover: CoverInfo | null
  preview: ExportPreview | null
  previewLoading: boolean
  busy: ExportBusy
  outcome: ExportOutcome | null
  errorCode: ErrorCode | null

  setFormat: (format: ExportFormat) => void
  setMode: (mode: ExportMode) => void
  patchContent: (patch: Partial<ExportContent>) => void
  patchStyle: (patch: Partial<ExportStyle>) => void
  setScope: (scope: ExportScope) => void
  setStatusIds: (ids: number[] | null) => void
  applyTemplate: (id: string) => void

  /** Modèles de l'utilisateur et couverture du projet. */
  loadMeta: () => Promise<void>
  saveTemplate: (name: string) => Promise<boolean>
  deleteTemplate: (id: string) => Promise<void>
  pickCover: () => Promise<void>
  removeCover: () => Promise<void>
  /** Relit l'aperçu (le texte en attente est enregistré d'abord). */
  refreshPreview: () => Promise<void>
  run: () => Promise<void>
  archive: () => Promise<void>
  reveal: () => Promise<void>
  clearOutcome: () => void
  reset: () => void
}

let previewRequest = 0

function codeOf(error: unknown): ErrorCode {
  return error instanceof AppError ? error.code : 'unknown'
}

/** Tous les modèles : intégrés d'abord, puis ceux de l'utilisateur. */
export function allTemplates(user: readonly ExportTemplate[]): ExportTemplate[] {
  return [...BUILTIN_TEMPLATES, ...user]
}

/** Modèle dont les options sont exactement les options courantes (hors périmètre), s'il y en a un. */
export function activeTemplate(
  options: ExportOptions,
  user: readonly ExportTemplate[]
): ExportTemplate | null {
  // Comparaison sur la forme canonique (l'ordre des clés ne compte pas).
  const canonical = (o: unknown): string => JSON.stringify(readTemplateOptions(o))
  const current = canonical(optionsToTemplate(options))
  return allTemplates(user).find((t) => canonical(t.options) === current) ?? null
}

const initial = {
  templates: [] as ExportTemplate[],
  cover: null as CoverInfo | null,
  preview: null as ExportPreview | null,
  previewLoading: false,
  busy: null as ExportBusy,
  outcome: null as ExportOutcome | null,
  errorCode: null as ErrorCode | null
}

export const useExportStore = create<ExportState>()(
  persist(
    (set, get) => ({
      options: DEFAULT_OPTIONS,
      ...initial,

      setFormat: (format) => {
        // Un format « texte » n'a pas de couverture ni de mise en page : on la retire pour ne rien cacher.
        const content = isPlainFormat(format)
          ? { ...get().options.content, cover: false }
          : get().options.content
        set({ options: { ...get().options, format, content }, outcome: null })
      },
      setMode: (mode) => set({ options: { ...get().options, mode }, outcome: null }),
      patchContent: (patch) =>
        set({
          options: { ...get().options, content: { ...get().options.content, ...patch } },
          outcome: null
        }),
      patchStyle: (patch) =>
        set({
          options: { ...get().options, style: { ...get().options.style, ...patch } },
          outcome: null
        }),
      setScope: (scope) => set({ options: { ...get().options, scope }, outcome: null }),
      setStatusIds: (statusIds) => set({ options: { ...get().options, statusIds }, outcome: null }),

      applyTemplate: (id) => {
        const tpl = allTemplates(get().templates).find((t) => t.id === id)
        if (!tpl) return
        const { scope, statusIds } = get().options
        set({
          options: {
            ...tpl.options,
            content: { ...tpl.options.content },
            style: { ...tpl.options.style },
            scope,
            statusIds
          },
          outcome: null
        })
      },

      loadMeta: async () => {
        try {
          const [templates, cover] = await Promise.all([
            api().export.templates(),
            api().export.cover()
          ])
          set({ templates: unwrap(templates), cover: unwrap(cover), errorCode: null })
        } catch (error) {
          set({ errorCode: codeOf(error) })
        }
      },

      saveTemplate: async (name) => {
        try {
          const templates = unwrap(
            await api().export.saveTemplate(name, optionsToTemplate(get().options))
          )
          set({ templates, outcome: { kind: 'saved-template', name }, errorCode: null })
          return true
        } catch (error) {
          set({ errorCode: codeOf(error) })
          return false
        }
      },

      deleteTemplate: async (id) => {
        try {
          set({ templates: unwrap(await api().export.deleteTemplate(id)), errorCode: null })
        } catch (error) {
          set({ errorCode: codeOf(error) })
        }
      },

      pickCover: async () => {
        try {
          const cover = unwrap(await api().export.pickCover())
          if (cover) {
            set({
              cover,
              options: { ...get().options, content: { ...get().options.content, cover: true } },
              errorCode: null
            })
          }
        } catch (error) {
          set({ errorCode: codeOf(error) })
        }
      },

      removeCover: async () => {
        try {
          unwrap(await api().export.removeCover())
          set({
            cover: null,
            options: { ...get().options, content: { ...get().options.content, cover: false } },
            errorCode: null
          })
        } catch (error) {
          set({ errorCode: codeOf(error) })
        }
      },

      refreshPreview: async () => {
        const request = ++previewRequest
        set({ previewLoading: true })
        try {
          await flushAll()
          const preview = unwrap(await api().export.preview(get().options))
          if (request === previewRequest) set({ preview, previewLoading: false, errorCode: null })
        } catch (error) {
          if (request === previewRequest) set({ previewLoading: false, errorCode: codeOf(error) })
        }
      },

      run: async () => {
        if (get().busy) return
        set({ busy: 'export', outcome: null, errorCode: null })
        try {
          await flushAll()
          const result = unwrap(await api().export.run(get().options))
          set({ busy: null, outcome: result ? { kind: 'export', result } : null })
        } catch (error) {
          set({ busy: null, errorCode: codeOf(error) })
        }
      },

      archive: async () => {
        if (get().busy) return
        set({ busy: 'archive', outcome: null, errorCode: null })
        try {
          await flushAll()
          const result = unwrap(await api().export.archive())
          set({ busy: null, outcome: result ? { kind: 'archive', result } : null })
        } catch (error) {
          set({ busy: null, errorCode: codeOf(error) })
        }
      },

      reveal: async () => {
        try {
          unwrap(await api().export.reveal())
        } catch (error) {
          set({ errorCode: codeOf(error) })
        }
      },

      clearOutcome: () => set({ outcome: null, errorCode: null }),

      reset: () => {
        previewRequest++
        set({ ...initial, options: { ...get().options, scope: { kind: 'all' }, statusIds: null } })
      }
    }),
    {
      name: 'imagina.export',
      version: 1,
      // Seuls les réglages (jamais le périmètre ni des identifiants du projet) sont mémorisés.
      partialize: (s) => ({ options: optionsToTemplate(s.options) }),
      // Valide les données lues : un stockage corrompu ne doit jamais casser l'affichage.
      merge: (persisted, current) => {
        const raw = (persisted ?? {}) as { options?: unknown }
        const tpl = readTemplateOptions(raw.options)
        return { ...current, options: { ...tpl, scope: { kind: 'all' }, statusIds: null } }
      }
    }
  )
)
