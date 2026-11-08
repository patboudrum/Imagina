import { describe, expect, it } from 'vitest'
import fr from '@renderer/i18n/fr.json'
import { ERROR_CODES } from '@shared/errors'
import { GRAMMAR_OPTIONS } from '@shared/grammar'

type Tree = { [key: string]: string | Tree }
const grammar = (fr as unknown as { grammar: Tree }).grammar

describe('textes de la correction', () => {
  it('chaque catégorie de contrôle a son libellé, chaque groupe aussi', () => {
    const options = grammar['option'] as Tree
    const groups = grammar['group'] as Tree
    for (const option of GRAMMAR_OPTIONS) {
      expect(options[option.id], `grammar.option.${option.id}`).toBeTruthy()
      expect(groups[option.group], `grammar.group.${option.group}`).toBeTruthy()
    }
  })

  it('les trois apparences de remarque sont nommées', () => {
    const visual = grammar['visual'] as Tree
    expect(Object.keys(visual).sort()).toEqual(['grammar', 'spelling', 'style'])
  })

  it('chaque code d’erreur est traduit', () => {
    const errors = (fr as unknown as { errors: Tree }).errors
    for (const code of ERROR_CODES) expect(errors[code], code).toBeTruthy()
  })
})
