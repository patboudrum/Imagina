import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch, stubFolderDialog, write } from './helpers'

// Assistant IA (phase 13a) : faux serveur Ollama local ; vérifie que rien n'est contacté tant que
// l'IA est coupée, puis le parcours complet (réglage, modèles, conversation, arrêt, coupure par projet).

const SHOTS = process.env['IMAGINA_SHOTS'] ?? ''

interface Fake {
  server: Server
  url: string
  requests: Array<{ method: string; url: string; body: string }>
}

async function startFakeOllama(): Promise<Fake> {
  const requests: Fake['requests'] = []
  const server = createServer((req: IncomingMessage, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      requests.push({ method: req.method ?? '', url: req.url ?? '', body })
      if (req.url === '/api/tags') {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ models: [{ name: 'llama3:8b' }, { name: 'mistral:7b' }] }))
        return
      }
      if (req.url === '/api/chat') {
        const asked = JSON.parse(body) as { messages: Array<{ content: string }> }
        const last = asked.messages[asked.messages.length - 1]?.content ?? ''
        res.setHeader('Content-Type', 'application/x-ndjson')
        const line = (content: string, done = false): string =>
          JSON.stringify({ message: { role: 'assistant', content }, done }) + '\n'
        if (last.includes('LONGUE')) {
          // Réponse qui ne se termine pas : sert à tester « Arrêter ».
          res.write(line('Il était une fois'))
          return
        }
        res.write(line('Havre'))
        setTimeout(() => {
          res.write(line('brume'))
          res.end(line('', true))
        }, 100)
        return
      }
      res.statusCode = 404
      res.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { server, url: `http://127.0.0.1:${port}`, requests }
}

test('assistant IA : coupé par défaut, puis réglage, modèles, conversation, arrêt, coupure par projet', async () => {
  test.setTimeout(90_000)
  const fake = await startFakeOllama()
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('Brumes')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Le manuscrit SECRET-DU-ROMAN ne doit jamais partir tout seul.')

    // ── Par défaut : aucun bouton d'assistant, aucune connexion ──
    await expect(page.getByTestId('open-ai')).toHaveCount(0)
    await page.getByTestId('nav-parametres').click()
    await page.getByTestId('settings-cat-ai').click()
    await expect(page.getByTestId('settings-ai-enabled')).not.toBeChecked()
    await expect(page.getByTestId('settings-ai-status')).toContainText('désactivé')

    // ── Activation : Ollama local, adresse du faux serveur, détection des modèles ──
    await page.getByTestId('settings-ai-enabled').check()
    await expect(page.getByTestId('settings-ai-provider')).toBeVisible()
    await expect(page.getByTestId('settings-ai-consent')).toHaveCount(0) // local : pas de consentement
    await page.getByTestId('settings-ai-url').fill(fake.url)
    await page.getByTestId('settings-ai-url').blur()
    await page.getByTestId('settings-ai-detect').click()
    await expect(page.getByTestId('settings-ai-models-result')).toContainText('2 modèles')
    await page.getByTestId('settings-ai-model').fill('llama3:8b')
    await page.getByTestId('settings-ai-model').blur()
    await expect(page.getByTestId('settings-ai-status')).toContainText('Prêt')
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'ai-settings.png') })

    // Les réglages sont dans settings.json, sans clé ni texte du projet.
    const saved = JSON.parse(readFileSync(join(userDataDir, 'settings.json'), 'utf8')) as {
      ai: Record<string, unknown>
    }
    expect(saved.ai).toMatchObject({ enabled: true, provider: 'ollama', ollamaModel: 'llama3:8b' })
    expect(saved.ai['remoteConsent']).toBe(false)

    // ── Conversation ──
    await page.getByTestId('nav-cartable').click()
    await page.getByTestId('open-ai').click()
    await expect(page.getByTestId('ai-where')).toContainText('rien n’est envoyé sur Internet')
    await page.getByTestId('ai-input').fill('Un nom de ville brumeuse ?')
    await page.keyboard.press('Control+Enter')
    await expect(page.getByTestId('ai-msg-assistant')).toContainText('Havrebrume')
    await expect(page.getByTestId('ai-send')).toBeVisible()
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'ai-dialog.png') })

    // Rien du manuscrit n'a été transmis : le serveur n'a vu que le message de l'auteur.
    const chats = fake.requests.filter((r) => r.url === '/api/chat')
    expect(chats).toHaveLength(1)
    expect(chats[0]?.body).toContain('Un nom de ville brumeuse ?')
    expect(chats.map((c) => c.body).join('')).not.toContain('SECRET-DU-ROMAN')

    // ── Arrêter une réponse qui ne finit pas ──
    await page.getByTestId('ai-input').fill('Une histoire LONGUE')
    await page.getByTestId('ai-send').click()
    await expect(page.getByTestId('ai-msg-assistant').last()).toContainText('Il était une fois')
    await page.getByTestId('ai-stop').click()
    await expect(page.getByTestId('ai-msg-assistant').last()).toContainText('réponse interrompue')
    await expect(page.getByTestId('ai-send')).toBeVisible()

    // Échap ferme la fenêtre.
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('ai-dialog')).toHaveCount(0)

    // ── Coupure par projet : le bouton disparaît, plus aucune connexion ──
    await page.getByTestId('nav-parametres').click()
    await page.getByTestId('settings-cat-ai').click()
    await page.getByTestId('settings-ai-project').uncheck()
    await expect(page.getByTestId('settings-ai-status')).toContainText('coupé pour ce projet')
    await page.getByTestId('nav-cartable').click()
    await expect(page.getByTestId('open-ai')).toHaveCount(0)
    const before = fake.requests.length
    await page.getByTestId('nav-parametres').click()
    await page.getByTestId('settings-cat-ai').click()
    await page.getByTestId('settings-ai-project').check()
    await page.getByTestId('settings-ai-enabled').uncheck()
    await page.getByTestId('nav-cartable').click()
    await expect(page.getByTestId('open-ai')).toHaveCount(0)
    expect(fake.requests.length).toBe(before)

    // ── Le choix est enregistré : coupé, avec le modèle conservé ──
    const final = JSON.parse(readFileSync(join(userDataDir, 'settings.json'), 'utf8')) as {
      ai: { enabled: boolean; ollamaModel: string }
    }
    expect(final.ai.enabled).toBe(false)
    expect(final.ai.ollamaModel).toBe('llama3:8b')
  } finally {
    fake.server.close()
    await app.close().catch(() => undefined)
  }
})
