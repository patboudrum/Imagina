/**
 * Point d'entrée du `worker_thread` du correcteur : charge Grammalecte puis répond aux
 * requêtes du processus principal. Tout le travail lourd se passe ici, jamais dans le
 * processus principal ni dans l'interface.
 */
import { parentPort, workerData } from 'node:worker_threads'
import { MAX_CHECK_TEXT_LENGTH } from '@shared/grammar'
import { GrammalecteEngine } from './engine'
import type { WorkerData, WorkerRequest, WorkerResponse } from './protocol'

const port = parentPort
if (!port) throw new Error('worker.ts doit être exécuté dans un worker_thread')

function send(message: WorkerResponse): void {
  port?.postMessage(message)
}

let engine: GrammalecteEngine
try {
  engine = GrammalecteEngine.load({ vendorDir: (workerData as WorkerData).vendorDir })
  send({ type: 'ready', version: engine.version })
} catch (error) {
  send({ type: 'load-failed', message: error instanceof Error ? error.message : String(error) })
  process.exit(1)
}

port.on('message', (request: WorkerRequest) => {
  try {
    switch (request.type) {
      case 'check': {
        const result = request.items.map((item) => {
          // Un paragraphe démesuré (ou une erreur du moteur) ne doit jamais bloquer les autres.
          if (item.text.length > MAX_CHECK_TEXT_LENGTH) return { key: item.key, issues: [] }
          try {
            return { key: item.key, issues: engine.check(item.text) }
          } catch (error) {
            console.error('[grammalecte] échec sur un paragraphe', error)
            return { key: item.key, issues: [] }
          }
        })
        send({ id: request.id, type: 'result', result })
        break
      }
      case 'suggest':
        send({ id: request.id, type: 'result', result: engine.suggest(request.word) })
        break
      case 'set-dictionary':
        send({ id: request.id, type: 'result', result: engine.setPersonalWords(request.words) })
        break
      case 'set-options':
        engine.setOptions(request.options)
        send({ id: request.id, type: 'result', result: null })
        break
      case 'set-ignored-rules':
        engine.setIgnoredRules(request.ruleIds)
        send({ id: request.id, type: 'result', result: null })
        break
    }
  } catch (error) {
    send({
      id: request.id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error)
    })
  }
})
