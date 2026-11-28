import { mkdtempSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch, stubFolderDialog, write } from './helpers'

// Aide à l'écriture dans l'éditeur (phase 13b) : reformuler la sélection et aider à décrire, avec un
// faux serveur Ollama. Vérifie ce qui part, que rien n'est appliqué sans geste, et l'annulation.

const SHOTS = process.env['IMAGINA_SHOTS'] ?? ''

interface Fake {
  server: Server
  url: string
  chats: Array<{ messages: Array<{ role: string; content: string }> }>
}

async function startFakeOllama(): Promise<Fake> {
  const chats: Fake['chats'] = []
  const server = createServer((req: IncomingMessage, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      if (req.url === '/api/tags') {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ models: [{ name: 'llama3:8b' }] }))
        return
      }
      if (req.url === '/api/chat') {
        const asked = JSON.parse(body) as Fake['chats'][number]
        chats.push(asked)
        const system = asked.messages[0]?.content ?? ''
        const reply = system.includes('décrire') ? 'Le pain tiédissait.' : 'La nuit écrase la gare.'
        const line = (content: string, done = false): string =>
          JSON.stringify({ message: { role: 'assistant', content }, done }) + '\n'
        res.setHeader('Content-Type', 'application/x-ndjson')
        res.write(line(reply.slice(0, 8)))
        setTimeout(() => res.end(line(reply.slice(8)) + line('', true)), 100)
        return
      }
      res.statusCode = 404
      res.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { server, url: `http://127.0.0.1:${port}`, chats }
}

test('aide à l’écriture : reformuler la sélection, aider à décrire, annuler', async () => {
  test.setTimeout(90_000)
  const fake = await startFakeOllama()
  const userDataDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-'))
  const projectsDir = mkdtempSync(join(tmpdir(), 'imagina-e2e-projects-'))
  const { app, page } = await launch(userDataDir)
  try {
    await stubFolderDialog(app, projectsDir)
    await page.getByTestId('new-project').click()
    await page.getByTestId('field-title').fill('SECRET-TITRE-DU-ROMAN')
    await page.getByTestId('create-project-submit').click()
    await expect(page.getByTestId('workspace')).toBeVisible()
    await page.getByTestId('add-chapter').click()
    await page.getByTestId('add-scene').click()
    await write(page, 'Il fait nuit sur la gare.')

    // ── IA coupée : aucun bouton dans la barre d'outils ──
    await expect(page.getByTestId('tb-ai-rephrase')).toHaveCount(0)
    await expect(page.getByTestId('tb-ai-describe')).toHaveCount(0)

    // ── Activation (Ollama, faux serveur) ──
    await page.getByTestId('nav-parametres').click()
    await page.getByTestId('settings-cat-ai').click()
    await page.getByTestId('settings-ai-enabled').check()
    await page.getByTestId('settings-ai-url').fill(fake.url)
    await page.getByTestId('settings-ai-url').blur()
    await page.getByTestId('settings-ai-model').fill('llama3:8b')
    await page.getByTestId('settings-ai-model').blur()
    await expect(page.getByTestId('settings-ai-status')).toContainText('Prêt')
    await page.getByTestId('nav-cartable').click()

    // ── Reformuler : le bouton exige une sélection ──
    const editor = page.getByTestId('editor-content')
    await editor.click()
    await page.keyboard.press('Control+End')
    await expect(page.getByTestId('tb-ai-rephrase')).toBeDisabled()
    await page.keyboard.press('Control+A')
    await expect(page.getByTestId('tb-ai-rephrase')).toBeEnabled()
    await page.getByTestId('tb-ai-rephrase').click()

    await expect(page.getByTestId('ai-assist')).toBeVisible()
    await expect(page.getByTestId('ai-assist-source')).toHaveValue('Il fait nuit sur la gare.')
    await expect(page.getByTestId('ai-assist-where')).toContainText(
      'rien n’est envoyé sur Internet'
    )
    // Rien n'est parti avant « Proposer ».
    expect(fake.chats).toHaveLength(0)

    await page.getByTestId('ai-assist-instruction').fill('plus sombre')
    await page.getByTestId('ai-assist-propose').click()
    await expect(page.getByTestId('ai-assist-proposal')).toContainText('La nuit écrase la gare.')
    await expect(page.getByTestId('ai-assist-status')).toContainText('Proposition prête')
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'ai-assist.png') })

    // Le serveur a vu les consignes de la tâche, la consigne et le passage — pas le titre du projet.
    expect(fake.chats).toHaveLength(1)
    const sent = fake.chats[0]!.messages
    expect(sent.map((m) => m.role)).toEqual(['system', 'user'])
    expect(sent[1]!.content).toContain('Consigne de l’auteur : plus sombre')
    expect(sent[1]!.content).toContain('<passage>\nIl fait nuit sur la gare.\n</passage>')
    expect(JSON.stringify(fake.chats)).not.toContain('SECRET-TITRE-DU-ROMAN')

    // Prête, mais le texte n'a pas bougé : il faut un geste.
    await page.getByTestId('ai-assist-close').click()
    await expect(page.getByTestId('ai-assist')).toHaveCount(0)
    await expect(editor).toContainText('Il fait nuit sur la gare.')

    // ── Même chose au clavier, puis remplacement et annulation d'un seul geste ──
    // À la fermeture, le focus revient à l'éditeur (mécanisme commun des fenêtres modales).
    await expect(editor).toBeFocused()
    await page.keyboard.press('Control+A')
    await page.keyboard.press('Alt+Shift+R')
    await expect(page.getByTestId('ai-assist')).toBeVisible()
    await page.getByTestId('ai-assist-propose').click()
    await expect(page.getByTestId('ai-assist-status')).toContainText('Proposition prête')
    await page.getByTestId('ai-assist-replace').click()
    await expect(page.getByTestId('ai-assist')).toHaveCount(0)
    await expect(editor).toContainText('La nuit écrase la gare.')
    await expect(editor).not.toContainText('Il fait nuit sur la gare.')

    await page.keyboard.press('Control+Z')
    await expect(editor).toContainText('Il fait nuit sur la gare.')
    await expect(editor).not.toContainText('La nuit écrase la gare.')

    // ── Aider à décrire : notes écrites dans la fenêtre, insertion après le curseur ──
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.getByTestId('tb-ai-describe').click()
    await expect(page.getByTestId('ai-assist-source')).toHaveValue('')
    await expect(page.getByTestId('ai-assist-propose')).toBeDisabled()
    await page.getByTestId('ai-assist-source').fill('une cuisine, odeur de pain')
    await page.getByTestId('ai-assist-propose').click()
    await expect(page.getByTestId('ai-assist-status')).toContainText('Proposition prête')
    await expect(page.getByTestId('ai-assist-replace')).toHaveCount(0)
    await page.getByTestId('ai-assist-insert').click()
    await expect(editor).toContainText('Il fait nuit sur la gare.')
    await expect(editor).toContainText('Le pain tiédissait.')
    const second = fake.chats[fake.chats.length - 1]!.messages
    expect(second[0]!.content).toContain('décrire')
    expect(second[1]!.content).toContain('une cuisine, odeur de pain')

    // ── Échap ferme et rien n'est modifié ──
    await page.getByTestId('tb-ai-describe').click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('ai-assist')).toHaveCount(0)
  } finally {
    fake.server.close()
    await app.close().catch(() => undefined)
  }
})
