import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { CheckItem, CheckedItem, GrammarIssue } from '@shared/grammar'
import {
  collectTextBlocks,
  issueAt,
  issueVisual,
  locateIssues,
  neighborIssue,
  type LocatedIssue
} from './grammar-blocks'

/** Demande d'ouverture du menu d'une remarque (clic droit ou Alt+Entrée). */
export interface IssueMenuRequest {
  located: LocatedIssue
  x: number
  y: number
}

export interface GrammarOptions {
  /** Vrai si la correction est active (réglage global ET réglage du projet). */
  isActive: () => boolean
  /** Vérifie des paragraphes (processus principal, dans un worker). */
  check: (items: CheckItem[]) => Promise<{ epoch: number; results: CheckedItem[] }>
  /** Époque connue des résultats valables (dictionnaire, règles, réglages, moteur). */
  getEpoch: () => number
  setEpoch: (epoch: number) => void
  /** Remarque que l'auteur a choisi d'ignorer. */
  isIgnored: (issue: GrammarIssue) => boolean
  /** La liste des remarques de la scène a changé. */
  onIssues: (issues: LocatedIssue[]) => void
  /** Le correcteur est (ou n'est plus) injoignable. */
  onUnavailable: (unavailable: boolean) => void
  onMenu: (request: IssueMenuRequest) => void
  /** Pause de frappe avant de vérifier (ms). */
  debounceMs: number
}

interface PluginState {
  decorations: DecorationSet
  /** Change quand l'ensemble des remarques change (pas quand elles ne font que se décaler). */
  version: number
}

export const grammarKey = new PluginKey<PluginState>('grammar')

const BATCH_SIZE = 40
const CACHE_LIMIT = 3000
const RECHECK_AFTER_STALE_MS = 250

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    grammar: {
      /** Relance la vérification (dictionnaire, réglages ou règles modifiés). */
      recheckGrammar: () => ReturnType
      /** Sélectionne la remarque suivante (1) ou précédente (-1). */
      goToGrammarIssue: (direction: 1 | -1) => ReturnType
    }
  }
}

function decorationsOf(view: EditorView): DecorationSet {
  return grammarKey.getState(view.state)?.decorations ?? DecorationSet.empty
}

/** Remarques actuellement affichées, avec leurs positions à jour. */
export function currentIssues(view: EditorView): LocatedIssue[] {
  return decorationsOf(view)
    .find()
    .map((d) => ({ issue: (d.spec as { issue: GrammarIssue }).issue, from: d.from, to: d.to }))
}

/**
 * Orchestre les vérifications : ne garde en mémoire que le résultat par texte de paragraphe,
 * ne demande que les paragraphes nouveaux ou modifiés, et ne bloque jamais la frappe (tout est
 * asynchrone et déclenché après une pause).
 */
class GrammarController {
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = false
  private rerun = false
  private destroyed = false
  private readonly cache = new Map<string, GrammarIssue[]>()
  private cacheEpoch = -1
  private version = 0

  constructor(
    private readonly view: EditorView,
    private readonly options: GrammarOptions
  ) {
    this.schedule(this.options.debounceMs)
  }

  schedule(delay: number): void {
    if (this.destroyed) return
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.run()
    }, delay)
  }

  destroy(): void {
    this.destroyed = true
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }

  private syncCacheEpoch(): void {
    const epoch = this.options.getEpoch()
    if (epoch !== this.cacheEpoch) {
      this.cache.clear()
      this.cacheEpoch = epoch
    }
  }

  private async run(): Promise<void> {
    if (this.destroyed) return
    if (!this.options.isActive()) {
      this.publish(DecorationSet.empty)
      this.options.onUnavailable(false)
      return
    }
    if (this.running) {
      this.rerun = true
      return
    }
    this.syncCacheEpoch()
    const missing = [
      ...new Set(
        collectTextBlocks(this.view.state.doc)
          .map((b) => b.text)
          .filter((text) => !this.cache.has(text))
      )
    ]
    if (missing.length === 0) {
      this.rebuild()
      return
    }

    this.running = true
    try {
      for (let i = 0; i < missing.length && !this.destroyed; i += BATCH_SIZE) {
        const batch = missing.slice(i, i + BATCH_SIZE)
        const { epoch, results } = await this.options.check(
          batch.map((text, index) => ({ key: String(index), text }))
        )
        if (this.destroyed) return
        const known = this.options.getEpoch()
        if (epoch < known) {
          // Résultat calculé avant un changement de dictionnaire ou de réglage : périmé.
          this.rerun = true
          break
        }
        if (epoch > known) {
          // Le moteur a redémarré ou changé : les résultats mémorisés ne sont plus fiables.
          this.options.setEpoch(epoch)
          this.cache.clear()
        }
        this.cacheEpoch = epoch
        for (const result of results) {
          const text = batch[Number(result.key)]
          if (text !== undefined) this.remember(text, result.issues)
        }
        this.options.onUnavailable(false)
        this.rebuild()
      }
    } catch {
      // Moteur indisponible : le texte reste simplement sans soulignement ; une nouvelle
      // modification (ou un rechargement) relancera une tentative.
      this.options.onUnavailable(true)
    } finally {
      this.running = false
      if (this.rerun && !this.destroyed) {
        this.rerun = false
        this.schedule(RECHECK_AFTER_STALE_MS)
      }
    }
  }

  private remember(text: string, issues: GrammarIssue[]): void {
    if (this.cache.size >= CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    this.cache.set(text, issues)
  }

  /** Reconstruit tous les soulignements à partir des résultats mémorisés et du document actuel. */
  private rebuild(): void {
    if (this.destroyed || this.view.isDestroyed) return
    const decorations: Decoration[] = []
    for (const block of collectTextBlocks(this.view.state.doc)) {
      const issues = this.cache.get(block.text)
      if (!issues) continue
      for (const located of locateIssues(block, issues)) {
        if (this.options.isIgnored(located.issue)) continue
        decorations.push(
          Decoration.inline(
            located.from,
            located.to,
            {
              class: `gc gc--${issueVisual(located.issue)}`,
              'data-gc-rule': located.issue.ruleId
            },
            { issue: located.issue, inclusiveStart: false, inclusiveEnd: false }
          )
        )
      }
    }
    this.publish(DecorationSet.create(this.view.state.doc, decorations))
  }

  private publish(decorations: DecorationSet): void {
    if (this.view.isDestroyed) return
    const current = decorationsOf(this.view)
    if (decorations === DecorationSet.empty && current === DecorationSet.empty) return
    this.version += 1
    const state: PluginState = { decorations, version: this.version }
    this.view.dispatch(this.view.state.tr.setMeta(grammarKey, state).setMeta('addToHistory', false))
  }
}

/**
 * Soulignements de la correction française dans l'éditeur (orthographe, grammaire, style).
 * Les soulignements sont de simples décorations : ils ne font pas partie du document, ne sont
 * jamais enregistrés et ne touchent ni à l'historique d'annulation ni au contenu.
 */
export const GrammarCheck = Extension.create<GrammarOptions>({
  name: 'grammarCheck',

  addOptions() {
    return {
      isActive: () => false,
      check: () => Promise.resolve({ epoch: 0, results: [] }),
      getEpoch: () => 0,
      setEpoch: () => undefined,
      isIgnored: () => false,
      onIssues: () => undefined,
      onUnavailable: () => undefined,
      onMenu: () => undefined,
      debounceMs: 700
    }
  },

  addCommands() {
    return {
      recheckGrammar: () => () => {
        controllers.get(this.editor)?.schedule(0)
        return true
      },
      goToGrammarIssue:
        (direction) =>
        ({ view, tr, dispatch }) => {
          const target = neighborIssue(currentIssues(view), view.state.selection.from, direction)
          if (!target) return false
          if (dispatch) {
            tr.setSelection(TextSelection.create(tr.doc, target.from, target.to)).scrollIntoView()
          }
          return true
        }
    }
  },

  addKeyboardShortcuts() {
    return {
      F8: () => this.editor.commands.goToGrammarIssue(1),
      'Shift-F8': () => this.editor.commands.goToGrammarIssue(-1),
      // Équivalent clavier du clic droit sur un soulignement.
      'Alt-Enter': () => {
        const { view } = this.editor
        const { from, to } = view.state.selection
        const located = issueAt(currentIssues(view), from) ?? issueAt(currentIssues(view), to)
        if (!located) return false
        const coords = view.coordsAtPos(located.from)
        this.options.onMenu({ located, x: coords.left, y: coords.bottom })
        return true
      }
    }
  },

  addProseMirrorPlugins() {
    const options = this.options
    const editor = this.editor
    return [
      new Plugin<PluginState>({
        key: grammarKey,
        state: {
          init: () => ({ decorations: DecorationSet.empty, version: 0 }),
          apply(tr, value) {
            const meta = tr.getMeta(grammarKey) as PluginState | undefined
            if (meta) return meta
            if (!tr.docChanged || value.decorations === DecorationSet.empty) return value
            // Le texte change : les soulignements suivent le texte, et disparaissent dès que le
            // mot signalé n'est plus le même (jusqu'à la prochaine vérification).
            const mapped = value.decorations.map(tr.mapping, tr.doc)
            const stale = mapped
              .find()
              .filter(
                (d) =>
                  tr.doc.textBetween(d.from, d.to, undefined, '\n') !==
                  (d.spec as { issue: GrammarIssue }).issue.text
              )
            if (stale.length === 0) return { decorations: mapped, version: value.version }
            return { decorations: mapped.remove(stale), version: value.version + 1 }
          }
        },
        props: {
          decorations: (state) => grammarKey.getState(state)?.decorations,
          handleDOMEvents: {
            contextmenu: (view, event) => {
              const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
              if (!at) return false
              const located = issueAt(currentIssues(view), at.pos)
              if (!located) return false
              event.preventDefault()
              options.onMenu({ located, x: event.clientX, y: event.clientY })
              return true
            }
          }
        },
        view(view) {
          const controller = new GrammarController(view, options)
          controllers.set(editor, controller)
          let lastVersion = 0
          return {
            update(updated, prev) {
              if (updated.state.doc !== prev.doc) controller.schedule(options.debounceMs)
              const state = grammarKey.getState(updated.state)
              if (state && state.version !== lastVersion) {
                lastVersion = state.version
                options.onIssues(currentIssues(updated))
              }
            },
            destroy() {
              controller.destroy()
              controllers.delete(editor)
              options.onIssues([])
            }
          }
        }
      })
    ]
  }
})

const controllers = new WeakMap<Editor, GrammarController>()
