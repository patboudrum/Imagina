import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Editor } from '@tiptap/core'
import type { CheckItem, CheckedItem, GrammarIssue } from '@shared/grammar'
import { createEditorExtensions } from '@renderer/features/editor/extensions'
import { currentIssues, type GrammarOptions } from '@renderer/features/editor/grammar-extension'
import type { LocatedIssue } from '@renderer/features/editor/grammar-blocks'

// ProseMirror interroge la géométrie du DOM, que jsdom n'implémente pas.
beforeEach(() => {
  const rect = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }
  const rects = Object.assign([], { item: () => null })
  Range.prototype.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect
  Range.prototype.getClientRects = () => rects as unknown as DOMRectList
  document.elementFromPoint = () => null
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

/** Faux correcteur : signale chaque occurrence du mot « poisonn ». */
function fakeIssue(text: string): GrammarIssue[] {
  const issues: GrammarIssue[] = []
  let at = text.indexOf('poisonn')
  while (at !== -1) {
    issues.push({
      kind: 'spelling',
      start: at,
      end: at + 7,
      text: 'poisonn',
      ruleId: 'spelling',
      category: '',
      message: '',
      suggestions: [],
      url: ''
    })
    at = text.indexOf('poisonn', at + 1)
  }
  return issues
}

interface Harness {
  editor: Editor
  check: ReturnType<typeof vi.fn>
  options: {
    active: boolean
    epoch: number
    ignored: Set<string>
    unavailable: boolean[]
    issues: LocatedIssue[][]
  }
}

function setup(text: string, overrides: Partial<GrammarOptions> = {}): Harness {
  const options = {
    active: true,
    epoch: 1,
    ignored: new Set<string>(),
    unavailable: [] as boolean[],
    issues: [] as LocatedIssue[][]
  }
  const check = vi.fn(async (items: CheckItem[]) => ({
    epoch: options.epoch,
    results: items.map((i): CheckedItem => ({ key: i.key, issues: fakeIssue(i.text) }))
  }))
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: createEditorExtensions({
      grammar: {
        isActive: () => options.active,
        check,
        getEpoch: () => options.epoch,
        setEpoch: (e) => (options.epoch = e),
        isIgnored: (issue) => options.ignored.has(issue.text),
        onIssues: (issues) => options.issues.push(issues),
        onUnavailable: (u) => options.unavailable.push(u),
        debounceMs: 700,
        ...overrides
      }
    }),
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Un autre paragraphe sans faute.' }] }
      ]
    }
  })
  return { editor, check, options }
}

async function settle(ms = 800): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

function underlined(editor: Editor): string[] {
  return currentIssues(editor.view).map((i) => editor.state.doc.textBetween(i.from, i.to))
}

describe('soulignements de la correction', () => {
  it('souligne les remarques après une pause, sans toucher au document', async () => {
    const { editor, check } = setup('Le chat mange du poisonn frais.')
    const before = JSON.stringify(editor.getJSON())
    expect(underlined(editor)).toEqual([])
    await settle()
    expect(underlined(editor)).toEqual(['poisonn'])
    expect(editor.view.dom.querySelector('.gc--spelling')?.textContent).toBe('poisonn')
    expect(JSON.stringify(editor.getJSON())).toBe(before)
    expect(check).toHaveBeenCalledOnce()
    editor.destroy()
  })

  it('ne vérifie pas pendant la frappe, seulement après la pause', async () => {
    const { editor, check } = setup('Texte correct.')
    await settle()
    check.mockClear()
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' suite')
    await settle(300)
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' encore')
    await settle(300)
    expect(check).not.toHaveBeenCalled()
    await settle(500)
    expect(check).toHaveBeenCalledOnce()
    editor.destroy()
  })

  it('ne redemande que les paragraphes modifiés', async () => {
    const { editor, check } = setup('Le poisonn est frais.')
    await settle()
    expect(check.mock.calls[0]?.[0]).toHaveLength(2)
    check.mockClear()
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' Et voilà.')
    await settle()
    const asked = (check.mock.calls[0]?.[0] as CheckItem[]).map((i) => i.text)
    expect(asked).toEqual(['Un autre paragraphe sans faute. Et voilà.'])
    editor.destroy()
  })

  it('le soulignement suit le texte quand on écrit avant, et disparaît quand le mot change', async () => {
    const { editor } = setup('Le poisonn frais.')
    await settle()
    editor.commands.insertContentAt(1, 'Zut ! ')
    expect(underlined(editor)).toEqual(['poisonn'])
    // On corrige le mot : le soulignement s'en va tout de suite, sans attendre la vérification.
    const [issue] = currentIssues(editor.view)
    editor.view.dispatch(editor.state.tr.insertText('poisson', issue!.from, issue!.to))
    expect(underlined(editor)).toEqual([])
    editor.destroy()
  })

  it("n'enregistre rien dans l'historique d'annulation", async () => {
    const { editor } = setup('Le poisonn frais.')
    await settle()
    expect(underlined(editor)).toEqual(['poisonn'])
    expect(editor.can().undo()).toBe(false)
    editor.destroy()
  })

  it('retire les soulignements quand la correction est coupée, les remet quand elle revient', async () => {
    const { editor, options } = setup('Le poisonn frais.')
    await settle()
    expect(underlined(editor)).toHaveLength(1)
    options.active = false
    editor.commands.recheckGrammar()
    await settle(10)
    expect(underlined(editor)).toEqual([])
    options.active = true
    editor.commands.recheckGrammar()
    await settle(10)
    expect(underlined(editor)).toEqual(['poisonn'])
    editor.destroy()
  })

  it("n'interroge pas le correcteur quand il est inactif", async () => {
    const { editor, check, options } = setup('Le poisonn frais.')
    options.active = false
    await settle()
    expect(check).not.toHaveBeenCalled()
    editor.destroy()
  })

  it('écarte les remarques ignorées', async () => {
    const { editor, options } = setup('Le poisonn frais.')
    options.ignored.add('poisonn')
    await settle()
    expect(underlined(editor)).toEqual([])
    options.ignored.clear()
    editor.commands.recheckGrammar()
    await settle(10)
    expect(underlined(editor)).toEqual(['poisonn'])
    editor.destroy()
  })

  it('écarte un résultat périmé et redemande', async () => {
    const { editor, check, options } = setup('Le poisonn frais.')
    let calls = 0
    check.mockImplementation(async (items: CheckItem[]) => {
      calls += 1
      // Premier résultat calculé avant un changement de dictionnaire (époque 1 < 2).
      const epoch = calls === 1 ? 1 : 2
      return { epoch, results: items.map((i) => ({ key: i.key, issues: fakeIssue(i.text) })) }
    })
    options.epoch = 2
    await settle(2000)
    expect(calls).toBe(2)
    expect(underlined(editor)).toEqual(['poisonn'])
    editor.destroy()
  })

  it('adopte une époque plus récente (moteur redémarré) et vide sa mémoire', async () => {
    const { editor, check, options } = setup('Le poisonn frais.')
    check.mockImplementation(async (items: CheckItem[]) => ({
      epoch: 5,
      results: items.map((i) => ({ key: i.key, issues: fakeIssue(i.text) }))
    }))
    await settle()
    expect(options.epoch).toBe(5)
    expect(underlined(editor)).toEqual(['poisonn'])
    editor.destroy()
  })

  it('signale l’indisponibilité du correcteur sans rien casser', async () => {
    const { editor, check, options } = setup('Le poisonn frais.')
    check.mockRejectedValue(new Error('hors service'))
    await settle()
    expect(options.unavailable).toContain(true)
    expect(underlined(editor)).toEqual([])
    // Le texte reste éditable.
    editor.commands.insertContentAt(1, 'A')
    expect(editor.getText()).toContain('A')
    // Une fois le correcteur revenu, une modification relance la vérification.
    check.mockImplementation(async (items: CheckItem[]) => ({
      epoch: options.epoch,
      results: items.map((i) => ({ key: i.key, issues: fakeIssue(i.text) }))
    }))
    editor.commands.insertContentAt(2, 'B')
    await settle()
    expect(options.unavailable.at(-1)).toBe(false)
    expect(underlined(editor)).toEqual(['poisonn'])
    editor.destroy()
  })

  it('publie la liste des remarques de la scène', async () => {
    const { editor, options } = setup('Un poisonn et un autre poisonn.')
    await settle()
    expect(options.issues.at(-1)).toHaveLength(2)
    editor.destroy()
    expect(options.issues.at(-1)).toEqual([])
  })

  it('navigue entre les remarques avec goToGrammarIssue', async () => {
    const { editor } = setup('Un poisonn et un autre poisonn.')
    await settle()
    editor.commands.setTextSelection(1)
    expect(editor.commands.goToGrammarIssue(1)).toBe(true)
    const { from, to } = editor.state.selection
    expect(editor.state.doc.textBetween(from, to)).toBe('poisonn')
    const first = from
    editor.commands.goToGrammarIssue(1)
    expect(editor.state.selection.from).toBeGreaterThan(first)
    editor.commands.goToGrammarIssue(1) // retour au début
    expect(editor.state.selection.from).toBe(first)
    editor.commands.goToGrammarIssue(-1)
    expect(editor.state.selection.from).toBeGreaterThan(first)
    editor.destroy()
  })

  it("ne fait rien s'il n'y a aucune remarque", async () => {
    const { editor } = setup('Tout va bien.')
    await settle()
    expect(editor.commands.goToGrammarIssue(1)).toBe(false)
    editor.destroy()
  })

  it('s’arrête proprement à la destruction (aucune vérification tardive)', async () => {
    const { editor, check } = setup('Le poisonn frais.')
    editor.destroy()
    await settle(2000)
    expect(check).not.toHaveBeenCalled()
  })
})
