import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, safeStorage } from 'electron'
import {
  parseAiSettingsPatch,
  parseApiKey,
  parseAssistRequest,
  parseChatRequest,
  parseRequestId
} from '@shared/ai'
import { parseBoolean } from '@shared/grammar-validation'
import { AppError, fail, ok, type Result } from '@shared/errors'
import { IPC } from '@shared/ipc'
import { AiService } from './ai/ai-service'
import { SecretStore, type SecretCipher } from './ai/secret-store'
import type { ProjectManager } from './project-manager'

async function guarded<T>(fn: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return ok(await fn())
  } catch (error) {
    if (error instanceof AppError) return fail(error.code)
    console.error('[imagina] erreur inattendue', error)
    return fail('unknown')
  }
}

/**
 * Chiffrement du trousseau système. Sous Linux, `safeStorage` répond « disponible » même quand
 * aucun trousseau n'existe (il se rabat sur un mot de passe écrit en dur) : ce cas est refusé.
 */
function systemCipher(): SecretCipher {
  return {
    isAvailable: () => {
      if (!safeStorage.isEncryptionAvailable()) return false
      if (process.platform === 'linux') {
        const backend = safeStorage.getSelectedStorageBackend()
        return backend !== 'basic_text' && backend !== 'unknown'
      }
      return true
    },
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (data) => safeStorage.decryptString(data)
  }
}

export function registerAiIpc(manager: ProjectManager): AiService {
  const secrets = new SecretStore(join(app.getPath('userData'), 'ai-key.bin'), systemCipher())
  const service = new AiService({
    getSettings: () => manager.getSettings().ai,
    updateSettings: (patch) => manager.updateAiSettings(patch).ai,
    secrets,
    currentSession: () => manager.current,
    emit: (event) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
          win.webContents.send(IPC.aiStream, event)
        }
      }
    }
  })

  ipcMain.handle(IPC.aiState, () => guarded(() => service.getState()))
  ipcMain.handle(IPC.aiUpdateSettings, (_event, patch: unknown) =>
    guarded(() => service.updateSettings(parseAiSettingsPatch(patch)))
  )
  ipcMain.handle(IPC.aiSetKey, (_event, key: unknown) =>
    guarded(() => service.setKey(parseApiKey(key)))
  )
  ipcMain.handle(IPC.aiClearKey, () => guarded(() => service.clearKey()))
  ipcMain.handle(IPC.aiSetProjectEnabled, (_event, enabled: unknown) =>
    guarded(() => service.setProjectEnabled(parseBoolean(enabled)))
  )
  ipcMain.handle(IPC.aiModels, () => guarded(() => service.listModels()))
  ipcMain.handle(IPC.aiChat, (_event, request: unknown) =>
    guarded(() => {
      service.startChat(parseChatRequest(request))
      return null
    })
  )
  ipcMain.handle(IPC.aiAssist, (_event, request: unknown) =>
    guarded(() => {
      service.startAssist(parseAssistRequest(request))
      return null
    })
  )
  ipcMain.handle(IPC.aiCancel, (_event, requestId: unknown) =>
    guarded(() => {
      service.cancel(parseRequestId(requestId))
      return null
    })
  )
  return service
}
