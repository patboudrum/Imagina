import type { TFunction } from 'i18next'
import { SECTION_IDS } from '@shared/sections'
import { splitSceneAtCursor } from '@renderer/features/cartable/node-actions'
import { getCurrentEditor } from '@renderer/features/editor/editor-bridge'
import { api } from '@renderer/lib/api'
import { flushAll } from '@renderer/lib/flush-registry'
import { useCartableStore, type CartableView } from '@renderer/store/cartable-store'
import { normalize } from '@renderer/lib/normalize'
import { useEditorSettings } from '@renderer/store/editor-settings-store'
import { useExportStore } from '@renderer/store/export-store'
import { useAiAssistStore } from '@renderer/store/ai-assist-store'
import { useAiStore } from '@renderer/store/ai-store'
import { useGrammarStore } from '@renderer/store/grammar-store'
import { useImportStore } from '@renderer/store/import-store'
import { useProjectStore } from '@renderer/store/project-store'
import { useReferenceStore } from '@renderer/store/reference-store'
import { useResearchStore } from '@renderer/store/research-store'
import { useSearchStore } from '@renderer/store/search-store'
import { useSettingsStore } from '@renderer/store/settings-store'
import { stepHit } from '@renderer/features/search/search-actions'
import { showInEditor } from '@renderer/features/research/reference-actions'
import { useUiStore } from '@renderer/store/ui-store'
import { useFocusSettings } from '@renderer/store/focus-settings-store'
import { toggleFocusMode } from '@renderer/features/focus/focus-actions'
import { FOCUS_LEVELS } from '@renderer/lib/focus-settings'
import { useWorldStore } from '@renderer/store/world-store'
import { mentionIdAt } from '@renderer/features/editor/mention-at'

export interface Command {
  id: string
  label: string
  /** Mots-clés additionnels pour la recherche. */
  keywords?: string
  run: () => void
}

export { normalize }

/** Filtre : tous les mots de la requête doivent apparaître (ordre libre). */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...commands]
  return commands.filter((c) => {
    const haystack = normalize(`${c.label} ${c.keywords ?? ''}`)
    return words.every((w) => haystack.includes(w))
  })
}

/** Commandes disponibles dans l'espace de travail (enrichies dans les phases suivantes). */
export function buildCommands(t: TFunction): Command[] {
  const ui = useUiStore.getState()
  const project = useProjectStore.getState()
  return [
    ...SECTION_IDS.map((id): Command => ({
      id: `goto-${id}`,
      label: t('palette.goTo', { section: t(`nav.${id}`) }),
      run: () => ui.setSection(id)
    })),
    { id: 'toggle-theme', label: t('palette.toggleTheme'), run: () => ui.cycleTheme() },
    {
      id: 'toggle-focus-mode',
      label: t('palette.focusMode'),
      keywords: 'sans distraction plein ecran ecriture zen concentration f11',
      run: toggleFocusMode
    },
    {
      id: 'toggle-typewriter',
      label: t('palette.typewriter'),
      keywords: 'machine a ecrire ligne centree sans distraction',
      run: () => {
        const focus = useFocusSettings.getState()
        focus.update({ typewriter: !focus.typewriter })
        project.showNotice(focus.typewriter ? 'notices.typewriterOff' : 'notices.typewriterOn')
      }
    },
    ...FOCUS_LEVELS.map((level): Command => ({
      id: `focus-level-${level}`,
      label: t(`palette.focusLevel.${level}`),
      keywords: 'focus estomper phrase paragraphe sans distraction',
      run: () => useFocusSettings.getState().update({ focusLevel: level })
    })),
    {
      id: 'ai-assistant',
      label: t('palette.aiAssistant'),
      keywords: 'ia intelligence artificielle assistant ollama openrouter reformuler idees',
      run: () => {
        const ai = useAiStore.getState()
        if (useAiAssistStore.getState().open) return
        if (ai.isAvailable()) {
          ai.openDialog()
        } else {
          // Pas encore prête : on mène l'auteur à la page de réglage.
          useSettingsStore.getState().setCategory('ai')
          ui.setSection('parametres')
        }
      }
    },
    {
      id: 'ai-rephrase',
      label: t('palette.aiRephrase'),
      keywords:
        'ia intelligence artificielle reformuler reecrire paraphrase style selection assistant',
      run: () => void useAiAssistStore.getState().openFor('rephrase')
    },
    {
      id: 'ai-describe',
      label: t('palette.aiDescribe'),
      keywords:
        'ia intelligence artificielle decrire description lieu objet ambiance enrichir assistant',
      run: () => void useAiAssistStore.getState().openFor('describe')
    },
    { id: 'toggle-inspector', label: t('panels.toggleInspector'), run: () => ui.toggleInspector() },
    {
      id: 'toggle-french-typography',
      label: t('palette.toggleTypography'),
      keywords: 'typographie francaise espaces insecables guillemets',
      run: () => {
        const settings = useEditorSettings.getState()
        settings.update({ frenchTypography: !settings.frenchTypography })
        project.showNotice(
          settings.frenchTypography ? 'notices.typographyOff' : 'notices.typographyOn'
        )
      }
    },
    {
      id: 'toggle-grammar',
      label: t('palette.toggleGrammar'),
      keywords: 'correction orthographe grammaire correcteur grammalecte soulignement',
      run: () => {
        const grammar = useGrammarStore.getState()
        const next = !useEditorSettings.getState().grammarEnabled
        grammar.setGlobalEnabled(next)
        project.showNotice(next ? 'notices.grammarOn' : 'notices.grammarOff')
      }
    },
    {
      id: 'toggle-grammar-project',
      label: t('palette.toggleGrammarProject'),
      keywords: 'correction orthographe grammaire correcteur projet',
      run: () => {
        const grammar = useGrammarStore.getState()
        if (!grammar.state) return
        const next = !grammar.state.projectEnabled
        void grammar.setProjectEnabled(next).then(() => {
          project.showNotice(next ? 'notices.grammarOn' : 'notices.grammarOff')
        })
      }
    },
    {
      id: 'next-grammar-issue',
      label: t('palette.nextIssue'),
      keywords: 'correction remarque suivante erreur faute',
      run: () => void getCurrentEditor()?.commands.goToGrammarIssue(1)
    },
    {
      id: 'previous-grammar-issue',
      label: t('palette.previousIssue'),
      keywords: 'correction remarque precedente erreur faute',
      run: () => void getCurrentEditor()?.commands.goToGrammarIssue(-1)
    },
    {
      id: 'grammar-dictionary',
      label: t('palette.grammarDictionary'),
      keywords: 'dictionnaire personnel mots regles ignorees correction categories',
      run: () => useGrammarStore.getState().setDialogOpen(true)
    },
    {
      id: 'add-selection-to-dictionary',
      label: t('palette.addSelectionToDictionary'),
      keywords: 'dictionnaire ajouter mot nom correction',
      run: () => {
        const editor = getCurrentEditor()
        const { from, to } = editor?.state.selection ?? { from: 0, to: 0 }
        const selected = editor?.state.doc.textBetween(from, to, ' ').trim() ?? ''
        if (selected === '') {
          project.showNotice('notices.nothingToAdd')
          return
        }
        void useGrammarStore
          .getState()
          .addWord(selected)
          .then((added) => {
            if (added) project.showNotice('notices.wordAdded')
          })
      }
    },
    {
      id: 'insert-scene-break',
      label: t('palette.sceneBreak'),
      keywords: 'separateur scene saut etoiles',
      run: () => void getCurrentEditor()?.chain().focus().setSceneBreak().run()
    },
    ...(['write', 'cards', 'outline', 'manuscript'] as CartableView[]).map((view): Command => ({
      id: `view-${view}`,
      label: t(`palette.view${view.charAt(0).toUpperCase()}${view.slice(1)}`),
      keywords: 'affichage vue mode cartable',
      run: () => {
        ui.setSection('cartable')
        useCartableStore.getState().setView(view)
      }
    })),
    ...(['part', 'chapter', 'scene'] as const).map((kind): Command => ({
      id: `add-${kind}`,
      label: t(`palette.add${kind.charAt(0).toUpperCase()}${kind.slice(1)}`),
      keywords: 'ajouter creer nouveau plan',
      run: () => void project.createNode(kind)
    })),
    {
      id: 'duplicate-node',
      label: t('palette.duplicate'),
      keywords: 'dupliquer copier',
      run: () => {
        const id = project.selectedNodeId
        if (id !== null) void project.duplicateNode(id)
      }
    },
    {
      id: 'trash-node',
      label: t('palette.trash'),
      keywords: 'supprimer corbeille effacer',
      run: () => {
        const id = project.selectedNodeId
        if (id !== null) void project.trashNode(id)
      }
    },
    {
      id: 'merge-node',
      label: t('palette.mergeNext'),
      keywords: 'fusionner joindre suivant',
      run: () => {
        const id = project.selectedNodeId
        if (id !== null) void project.mergeWithNext(id)
      }
    },
    {
      id: 'split-scene',
      label: t('palette.split'),
      keywords: 'scinder couper diviser scene',
      run: () => void splitSceneAtCursor(t)
    },
    {
      id: 'take-snapshot',
      label: t('palette.snapshot'),
      keywords: 'instantane version copie',
      run: () => {
        const id = project.selectedNodeId
        const node = project.nodes.find((n) => n.id === id)
        if (id === null || node?.kind !== 'scene') return
        void (async () => {
          await flushAll()
          const result = await api().snapshots.create(id, '')
          if (result.ok) project.showNotice('notices.snapshotCreated')
        })()
      }
    },
    {
      id: 'manage-statuses',
      label: t('palette.manageStatuses'),
      keywords: 'statuts avancement',
      run: () => useCartableStore.getState().setStatusManagerOpen(true)
    },
    {
      id: 'manage-tags',
      label: t('palette.manageTags'),
      keywords: 'etiquettes mots-cles',
      run: () => useCartableStore.getState().setTagManagerOpen(true)
    },
    {
      id: 'open-trash',
      label: t('palette.openTrash'),
      keywords: 'corbeille supprimes',
      run: () => {
        ui.setSection('cartable')
        useCartableStore.getState().setTrashOpen(true)
      }
    },
    {
      id: 'backup-now',
      label: t('palette.backupNow'),
      keywords: 'sauvegarde backup copie',
      run: () => void project.createBackup()
    },
    ...(['character', 'place', 'object'] as const).map((kind): Command => ({
      id: `new-entity-${kind}`,
      label: t(`palette.newEntity.${kind}`),
      keywords: 'monde fiche creer nouveau ajouter',
      run: () => {
        const world = useWorldStore.getState()
        const category = world.categories.find((c) => c.kind === kind)
        if (!category) return
        ui.setSection('monde')
        void world.createEntity(category.id, t(`world.newName.${kind}`))
      }
    })),
    {
      id: 'open-mention',
      label: t('palette.openMention'),
      keywords: 'monde fiche lien mention arobase ouvrir',
      run: () => {
        const editor = getCurrentEditor()
        const id = editor ? mentionIdAt(editor.state) : null
        if (id === null) project.showNotice('notices.noMention')
        else useWorldStore.getState().openEntity(id)
      }
    },
    // Une commande par fiche : « Fiche : Aldéran » (le filtre ignore accents et casse).
    ...useWorldStore
      .getState()
      .entities.filter((e) => !e.trashed)
      .map((entity): Command => ({
        id: `entity-${entity.id}`,
        label: t('palette.openEntity', { name: entity.name }),
        keywords: `monde fiche ${entity.aliases.join(' ')} ${entity.summary}`,
        run: () => useWorldStore.getState().openEntity(entity.id)
      })),
    ...(['note', 'url', 'quote'] as const).map((kind): Command => ({
      id: `new-research-${kind}`,
      label: t(`palette.newResearch.${kind}`),
      keywords: 'recherche documentation creer nouveau ajouter',
      run: () => {
        ui.setSection('recherche')
        void useResearchStore.getState().createItem(kind, t(`research.newTitle.${kind}`))
      }
    })),
    {
      id: 'import-research',
      label: t('palette.importResearch'),
      keywords: 'recherche documentation importer fichier pdf image ajouter',
      run: () => {
        ui.setSection('recherche')
        void useResearchStore.getState().chooseFiles()
      }
    },
    {
      id: 'toggle-reference',
      label: t('palette.toggleReference'),
      keywords: 'recherche reference panneau cote editeur documentation',
      run: () => {
        useCartableStore.getState().setView('write')
        ui.setSection('cartable')
        useReferenceStore.getState().toggle()
      }
    },
    // Deux commandes par document : l'ouvrir dans la Recherche, ou l'afficher près de l'éditeur.
    ...useResearchStore
      .getState()
      .items.filter((i) => !i.trashed)
      .flatMap((item): Command[] => {
        const title = item.title || t('research.untitled')
        const keywords = `recherche documentation ${item.source} ${item.fileName} ${item.url}`
        return [
          {
            id: `research-${item.id}`,
            label: t('palette.openResearch', { title }),
            keywords,
            run: () => useResearchStore.getState().openItem(item.id)
          },
          {
            id: `research-pin-${item.id}`,
            label: t('palette.pinResearch', { title }),
            keywords: `${keywords} reference cote editeur`,
            run: () => showInEditor(item.id)
          }
        ]
      }),
    {
      id: 'search-project',
      label: t('palette.search'),
      keywords: 'rechercher recherche chercher trouver texte projet global ctrl maj f',
      run: () => useSearchStore.getState().openPanel()
    },
    {
      id: 'search-replace',
      label: t('palette.searchReplace'),
      keywords: 'rechercher remplacer remplacement global regex expression reguliere',
      run: () => useSearchStore.getState().openPanel({ replace: true })
    },
    {
      id: 'search-selection',
      label: t('palette.searchSelection'),
      keywords: 'rechercher selection texte selectionne chercher',
      run: () => {
        const editor = getCurrentEditor()
        const { from, to } = editor?.state.selection ?? { from: 0, to: 0 }
        const selected = editor?.state.doc.textBetween(from, to, ' ').trim() ?? ''
        if (selected === '' || selected.length > 200) project.showNotice('notices.nothingToSearch')
        else useSearchStore.getState().openPanel({ text: selected })
      }
    },
    {
      id: 'search-next',
      label: t('palette.searchNext'),
      keywords: 'recherche resultat occurrence suivant suivante f3',
      run: () => {
        if (!stepHit(1)) project.showNotice('notices.noSearchResults')
      }
    },
    {
      id: 'search-previous',
      label: t('palette.searchPrevious'),
      keywords: 'recherche resultat occurrence precedent precedente maj f3',
      run: () => {
        if (!stepHit(-1)) project.showNotice('notices.noSearchResults')
      }
    },
    // Une commande par recherche enregistrée : « Recherche enregistrée : Dialogues ».
    ...useSearchStore.getState().saved.map((saved): Command => ({
      id: `saved-search-${saved.id}`,
      label: t('palette.savedSearch', { name: saved.name }),
      keywords: `rechercher recherche enregistree ${saved.query.text}`,
      run: () => useSearchStore.getState().loadQuery(saved.query)
    })),
    {
      id: 'export-open',
      label: t('palette.exportOpen'),
      keywords: 'exporter export pdf epub docx word texte markdown html manuscrit',
      run: () => ui.setSection('export')
    },
    {
      id: 'export-archive',
      label: t('palette.exportArchive'),
      keywords: 'archive zip sauvegarde complete projet backup exporter',
      run: () => {
        ui.setSection('export')
        void useExportStore.getState().archive()
      }
    },
    {
      id: 'import-manuscript',
      label: t('palette.importManuscript'),
      keywords: 'importer import manuscrit word docx markdown texte txt fichier chapitres',
      run: () => {
        ui.setSection('cartable')
        void useImportStore.getState().start()
      }
    },
    {
      id: 'restore-archive',
      label: t('palette.restoreArchive'),
      keywords: 'restaurer archive zip projet sauvegarde complete rouvrir importer',
      run: () => void project.restoreArchive()
    },
    { id: 'go-home', label: t('palette.goHome'), run: () => void project.closeProject() }
  ]
}
