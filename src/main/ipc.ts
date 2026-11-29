import { existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC, isThemeSource, type AppInfo } from '@shared/ipc'
import {
  parseCreateNode,
  parseGoal,
  parseIdList,
  parseLabelInput,
  parseLabelPatch,
  parseMetaPatch,
  parseMove,
  parseNewProjectInput,
  parseNodeId,
  parseNodeTitle,
  parseSnapshotLabel,
  parseSplit
} from '@shared/validation'
import { parseBackupPatch } from '@shared/app-settings'
import { isDocJson } from '@shared/prosemirror-text'
import type { OpenedProject } from '@shared/project'
import {
  parseBoolean,
  parseCheckItems,
  parseDictionaryWord,
  parseOptions,
  parseRuleId,
  parseSuggestWord
} from '@shared/grammar-validation'
import type { GrammarService } from './grammar/grammar-service'
import type { ProjectManager } from './project-manager'

// Textes des boîtes de dialogue natives (processus principal, hors i18n de l'interface).
const DIALOG_TEXT = {
  chooseParent: 'Choisir le dossier où créer le projet',
  chooseProject: 'Ouvrir un projet IMAGINA (dossier .imagina)'
} as const

/** Convertit toute exception en résultat typé (les messages d'erreur d'Electron sont peu fiables). */
function toResult<T>(fn: () => T): Result<T> {
  try {
    return ok(fn())
  } catch (error) {
    if (error instanceof AppError) return fail(error.code)
    console.error('[imagina] erreur inattendue', error)
    return fail('unknown')
  }
}

/** Version asynchrone de `toResult` (le correcteur travaille dans un worker). */
async function toResultAsync<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return ok(await fn())
  } catch (error) {
    if (error instanceof AppError) return fail(error.code)
    console.error('[imagina] erreur inattendue', error)
    return fail('unknown')
  }
}

function windowOf(event: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

export function registerIpc(manager: ProjectManager, grammar: GrammarService): void {
  ipcMain.handle(IPC.setThemeSource, (_event, source: unknown) => {
    if (!isThemeSource(source)) throw new Error('Thème invalide')
    nativeTheme.themeSource = source
  })

  ipcMain.handle(IPC.setFullScreen, (event, fullScreen: unknown) => {
    if (typeof fullScreen !== 'boolean') throw new Error('Plein écran invalide')
    windowOf(event)?.setFullScreen(fullScreen)
  })

  ipcMain.handle(IPC.getAppInfo, (): AppInfo => ({
    name: 'IMAGINA',
    version: __APP_VERSION__,
    platform: process.platform
  }))

  // Licence et notices : à côté de l'application empaquetée (extraResources), à la racine du
  // dépôt en développement (out/main → ../..). Sans fichier, rien ne s'ouvre.
  ipcMain.handle(IPC.showLicenses, (): void => {
    const dir = app.isPackaged ? process.resourcesPath : join(__dirname, '..', '..')
    const file = join(dir, 'LICENSE')
    if (existsSync(file)) shell.showItemInFolder(file)
  })

  // ── Projets ──────────────────────────────────────────────────────────────

  ipcMain.handle(
    IPC.projectCreate,
    async (event, raw: unknown): Promise<Result<OpenedProject | null>> => {
      let input
      try {
        input = parseNewProjectInput(raw)
      } catch (error) {
        return error instanceof AppError ? fail(error.code) : fail('unknown')
      }
      const options = {
        title: DIALOG_TEXT.chooseParent,
        defaultPath: app.getPath('documents'),
        properties: ['openDirectory', 'createDirectory'] as Array<
          'openDirectory' | 'createDirectory'
        >
      }
      const win = windowOf(event)
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)
      const parent = picked.filePaths[0]
      if (picked.canceled || !parent) return ok(null)
      return toResult(() => manager.create(parent, input))
    }
  )

  ipcMain.handle(
    IPC.projectOpen,
    async (event, path: unknown): Promise<Result<OpenedProject | null>> => {
      let dir: string | undefined
      if (path !== undefined) {
        // Un chemin fourni par l'interface doit provenir de la liste des projets récents.
        if (typeof path !== 'string' || !isAbsolute(path) || !manager.isRecent(path)) {
          return fail('invalid-input')
        }
        dir = path
      } else {
        const options = {
          title: DIALOG_TEXT.chooseProject,
          defaultPath: app.getPath('documents'),
          properties: ['openDirectory'] as Array<'openDirectory'>
        }
        const win = windowOf(event)
        const picked = win
          ? await dialog.showOpenDialog(win, options)
          : await dialog.showOpenDialog(options)
        dir = picked.filePaths[0]
        if (picked.canceled || !dir) return ok(null)
      }
      const target = dir
      return toResult(() => manager.open(target))
    }
  )

  ipcMain.handle(IPC.projectClose, () =>
    toResult(() => {
      manager.close()
      return null
    })
  )

  ipcMain.handle(IPC.projectCurrent, () =>
    toResult(() => manager.current?.getOpenedProject() ?? null)
  )

  ipcMain.handle(IPC.projectListRecent, () => manager.listRecent())

  ipcMain.handle(IPC.projectForgetRecent, (_event, path: unknown) => {
    if (typeof path === 'string') manager.forgetRecent(path)
  })

  // ── Nœuds ────────────────────────────────────────────────────────────────

  ipcMain.handle(IPC.nodeCreate, (_event, raw: unknown) =>
    toResult(() => manager.requireSession().createNodeInPlan(parseCreateNode(raw)))
  )

  ipcMain.handle(IPC.nodeGet, (_event, id: unknown) =>
    toResult(() => manager.requireSession().getNode(parseNodeId(id)))
  )

  ipcMain.handle(IPC.nodeSaveContent, (_event, raw: unknown) =>
    toResult(() => {
      const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
      const contentJson = v['contentJson']
      if (!isDocJson(contentJson)) throw new AppError('invalid-input')
      return manager.requireSession().saveContent(parseNodeId(v['id']), contentJson)
    })
  )

  ipcMain.handle(IPC.nodeRename, (_event, id: unknown, title: unknown) =>
    toResult(() => manager.requireSession().renameNode(parseNodeId(id), parseNodeTitle(title)))
  )

  ipcMain.handle(IPC.nodeSetWordGoal, (_event, id: unknown, goal: unknown) =>
    toResult(() => manager.requireSession().setNodeWordGoal(parseNodeId(id), parseGoal(goal)))
  )

  ipcMain.handle(IPC.nodeGetNotes, (_event, id: unknown) =>
    toResult(() => manager.requireSession().getNodeNotes(parseNodeId(id)))
  )

  ipcMain.handle(IPC.nodeUpdateMeta, (_event, id: unknown, patch: unknown) =>
    toResult(() => manager.requireSession().updateNodeMeta(parseNodeId(id), parseMetaPatch(patch)))
  )

  ipcMain.handle(IPC.nodeSetTags, (_event, id: unknown, tagIds: unknown) =>
    toResult(() => manager.requireSession().setNodeTags(parseNodeId(id), parseIdList(tagIds)))
  )

  ipcMain.handle(IPC.nodeMove, (_event, raw: unknown) =>
    toResult(() => {
      const m = parseMove(raw)
      return manager.requireSession().moveNode(m.id, m.parentId, m.index)
    })
  )

  ipcMain.handle(IPC.nodeDuplicate, (_event, id: unknown, title: unknown) =>
    toResult(() =>
      manager.requireSession().duplicateNode(parseNodeId(id), parseNodeTitle(title ?? ''))
    )
  )

  ipcMain.handle(IPC.nodeTrash, (_event, id: unknown) =>
    toResult(() => manager.requireSession().trashNode(parseNodeId(id)))
  )

  ipcMain.handle(IPC.nodeRestore, (_event, id: unknown) =>
    toResult(() => manager.requireSession().restoreNode(parseNodeId(id)))
  )

  ipcMain.handle(IPC.nodePurge, (_event, id: unknown) =>
    toResult(() => manager.requireSession().purgeNode(parseNodeId(id)))
  )

  ipcMain.handle(IPC.nodeEmptyTrash, () => toResult(() => manager.requireSession().emptyTrash()))

  ipcMain.handle(IPC.nodeMerge, (_event, id: unknown) =>
    toResult(() => manager.requireSession().mergeWithNext(parseNodeId(id)))
  )

  ipcMain.handle(IPC.nodeSplit, (_event, raw: unknown) =>
    toResult(() => manager.requireSession().splitScene(parseSplit(raw)))
  )

  ipcMain.handle(IPC.nodeManuscript, () => toResult(() => manager.requireSession().getManuscript()))

  // ── Statuts et étiquettes ────────────────────────────────────────────────

  ipcMain.handle(IPC.statusCreate, (_event, raw: unknown) =>
    toResult(() => {
      const input = parseLabelInput(raw)
      return manager.requireSession().createStatus(input.name, input.color)
    })
  )

  ipcMain.handle(IPC.statusUpdate, (_event, id: unknown, patch: unknown) =>
    toResult(() => manager.requireSession().updateStatus(parseNodeId(id), parseLabelPatch(patch)))
  )

  ipcMain.handle(IPC.statusDelete, (_event, id: unknown) =>
    toResult(() => manager.requireSession().deleteStatus(parseNodeId(id)))
  )

  ipcMain.handle(IPC.statusReorder, (_event, ids: unknown) =>
    toResult(() => manager.requireSession().reorderStatuses(parseIdList(ids)))
  )

  ipcMain.handle(IPC.tagCreate, (_event, raw: unknown) =>
    toResult(() => {
      const input = parseLabelInput(raw)
      return manager.requireSession().createTag(input.name, input.color)
    })
  )

  ipcMain.handle(IPC.tagUpdate, (_event, id: unknown, patch: unknown) =>
    toResult(() => manager.requireSession().updateTag(parseNodeId(id), parseLabelPatch(patch)))
  )

  ipcMain.handle(IPC.tagDelete, (_event, id: unknown) =>
    toResult(() => manager.requireSession().deleteTag(parseNodeId(id)))
  )

  // ── Instantanés ──────────────────────────────────────────────────────────

  ipcMain.handle(IPC.snapshotCreate, (_event, nodeId: unknown, label: unknown) =>
    toResult(() =>
      manager.requireSession().createSnapshot(parseNodeId(nodeId), parseSnapshotLabel(label))
    )
  )

  ipcMain.handle(IPC.snapshotList, (_event, nodeId: unknown) =>
    toResult(() => manager.requireSession().listSnapshots(parseNodeId(nodeId)))
  )

  ipcMain.handle(IPC.snapshotGet, (_event, id: unknown) =>
    toResult(() => manager.requireSession().getSnapshot(parseNodeId(id)))
  )

  ipcMain.handle(IPC.snapshotRestore, (_event, id: unknown) =>
    toResult(() => manager.requireSession().restoreSnapshot(parseNodeId(id)))
  )

  ipcMain.handle(IPC.snapshotDelete, (_event, id: unknown) =>
    toResult(() => {
      manager.requireSession().deleteSnapshot(parseNodeId(id))
      return null
    })
  )

  // ── Objectifs ────────────────────────────────────────────────────────────

  ipcMain.handle(IPC.projectSetWordGoal, (_event, goal: unknown) =>
    toResult(() => manager.requireSession().setProjectWordGoal(parseGoal(goal)))
  )

  ipcMain.handle(IPC.projectSetDailyGoal, (_event, goal: unknown) =>
    toResult(() => manager.requireSession().setDailyGoal(parseGoal(goal)))
  )

  // ── Sauvegardes ──────────────────────────────────────────────────────────

  ipcMain.handle(IPC.backupCreate, () =>
    toResult(() => manager.requireSession().createBackup('manual'))
  )

  ipcMain.handle(IPC.backupList, () => toResult(() => manager.requireSession().listBackups()))

  ipcMain.handle(IPC.backupOpenFolder, () =>
    toResultAsync(async () => {
      const failure = await shell.openPath(manager.requireSession().backupsDir())
      if (failure !== '') throw new AppError('io-error')
      return null
    })
  )

  ipcMain.handle(IPC.projectCheckIntegrity, () =>
    toResult(() => manager.requireSession().checkIntegrity())
  )

  // ── Réglages de l'application ────────────────────────────────────────────

  ipcMain.handle(IPC.settingsGet, () => toResult(() => manager.getSettings()))

  ipcMain.handle(IPC.settingsSetBackup, (_event, patch: unknown) =>
    toResult(() => manager.updateBackupSettings(parseBackupPatch(patch)))
  )

  // ── Correction française ─────────────────────────────────────────────────

  ipcMain.handle(IPC.grammarState, () => toResult(() => grammar.getState()))

  ipcMain.handle(IPC.grammarCheck, (_event, items: unknown) =>
    toResultAsync(() => grammar.check(parseCheckItems(items)))
  )

  ipcMain.handle(IPC.grammarSuggest, (_event, word: unknown) =>
    toResultAsync(() => grammar.suggest(parseSuggestWord(word)))
  )

  ipcMain.handle(IPC.grammarSetEnabled, (_event, enabled: unknown) =>
    toResultAsync(() => grammar.setEnabled(parseBoolean(enabled)))
  )

  ipcMain.handle(IPC.grammarAddWord, (_event, word: unknown) =>
    toResultAsync(() => grammar.addWord(parseDictionaryWord(word)))
  )

  ipcMain.handle(IPC.grammarRemoveWord, (_event, id: unknown) =>
    toResultAsync(() => grammar.removeWord(parseNodeId(id)))
  )

  ipcMain.handle(IPC.grammarIgnoreRule, (_event, ruleId: unknown) =>
    toResultAsync(() => grammar.ignoreRule(parseRuleId(ruleId)))
  )

  ipcMain.handle(IPC.grammarSetOptions, (_event, options: unknown) =>
    toResultAsync(() => grammar.setOptions(parseOptions(options)))
  )

  ipcMain.handle(IPC.grammarReactivateRule, (_event, ruleId: unknown) =>
    toResultAsync(() => grammar.reactivateRule(parseRuleId(ruleId)))
  )
}
