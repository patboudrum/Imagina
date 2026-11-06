import { describe, expect, it } from 'vitest'
import { filterCommands, normalize, type Command } from '@renderer/features/commands/commands'

const noop = (): void => undefined
const commands: Command[] = [
  { id: 'a', label: 'Aller à : Statistiques', run: noop },
  { id: 'b', label: 'Basculer le thème', keywords: 'sombre clair', run: noop },
  { id: 'c', label: 'Retourner à l’accueil', run: noop }
]

describe('palette de commandes', () => {
  it('normalise accents et casse', () => {
    expect(normalize('ÉTÉ Où')).toBe('ete ou')
  })

  it('retourne tout si la requête est vide', () => {
    expect(filterCommands(commands, '  ')).toHaveLength(3)
  })

  it('ignore les accents et la casse', () => {
    expect(filterCommands(commands, 'THEME').map((c) => c.id)).toEqual(['b'])
    expect(filterCommands(commands, 'accueil').map((c) => c.id)).toEqual(['c'])
  })

  it('exige tous les mots dans un ordre libre, mots-clés inclus', () => {
    expect(filterCommands(commands, 'statistiques aller').map((c) => c.id)).toEqual(['a'])
    expect(filterCommands(commands, 'sombre')).toHaveLength(1)
    expect(filterCommands(commands, 'inexistant')).toHaveLength(0)
  })
})
