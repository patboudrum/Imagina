import { describe, expect, it } from 'vitest'
import { frenchTypographyEdit, NBSP, NNBSP, type TypographyEdit } from '@shared/french-typography'

/** Simule la frappe : applique la correction éventuelle, sinon insère le caractère tel quel. */
function type(text: string, chars: string): string {
  let out = text
  for (const ch of Array.from(chars)) {
    const edit: TypographyEdit | null = frenchTypographyEdit(out, ch)
    out = edit ? out.slice(0, out.length - edit.deleteBefore) + edit.insert : out + ch
  }
  return out
}

describe('typographie française à la frappe', () => {
  it('remplace l’apostrophe droite par une apostrophe courbe', () => {
    expect(type('', "l'homme")).toBe('l’homme')
    expect(type('', "aujourd'hui")).toBe('aujourd’hui')
  })

  it('met une espace fine insécable avant ; ! ?', () => {
    expect(type('', 'Vraiment?')).toBe(`Vraiment${NNBSP}?`)
    expect(type('', 'Non!')).toBe(`Non${NNBSP}!`)
    expect(type('', 'Oui; non')).toBe(`Oui${NNBSP}; non`)
  })

  it('transforme l’espace déjà tapée avant la ponctuation haute', () => {
    expect(type('', 'Vraiment ?')).toBe(`Vraiment${NNBSP}?`)
    expect(type('', 'Vraiment ?!')).toBe(`Vraiment${NNBSP}?!`)
  })

  it('met une espace insécable avant « : »', () => {
    expect(type('', 'Voici : un test')).toBe(`Voici${NBSP}: un test`)
    expect(type('', 'Voici: un test')).toBe(`Voici${NBSP}: un test`)
  })

  it('ne touche pas aux heures, adresses et paramètres', () => {
    expect(type('', 'à 12:30')).toBe('à 12:30')
    expect(type('', 'https://exemple.fr/page?id=3')).toBe('https://exemple.fr/page?id=3')
    expect(type('', 'écrire à nom@exemple.fr?')).toBe('écrire à nom@exemple.fr?')
  })

  it('n’ajoute rien en début de paragraphe ni après une autre ponctuation haute', () => {
    expect(type('', '?')).toBe('?')
    expect(type('', 'Quoi?!')).toBe(`Quoi${NNBSP}?!`)
    expect(type('', 'Quoi…?')).toBe('Quoi…?')
  })

  it('ne double pas une espace insécable déjà correcte', () => {
    expect(frenchTypographyEdit(`Oui${NNBSP}`, '?')).toBeNull()
    expect(frenchTypographyEdit(`Voici${NBSP}`, ':')).toBeNull()
  })

  it('met les guillemets « » avec espaces fines insécables', () => {
    expect(type('', '"Bonjour"')).toBe(`«${NNBSP}Bonjour${NNBSP}»`)
    expect(type('Il dit ', '"Salut".')).toBe(`Il dit «${NNBSP}Salut${NNBSP}».`)
    expect(type('', 'Il dit "oui" puis "non"')).toBe(
      `Il dit «${NNBSP}oui${NNBSP}» puis «${NNBSP}non${NNBSP}»`
    )
  })

  it('accepte les guillemets français saisis directement', () => {
    expect(type('', '« Bonjour »')).toBe(`«${NNBSP}Bonjour${NNBSP}»`)
    expect(type('', '«Bonjour»')).toBe(`«${NNBSP}Bonjour${NNBSP}»`)
  })

  it('transforme << et >> en guillemets français', () => {
    expect(type('', '<<Oui>>')).toBe(`«${NNBSP}Oui${NNBSP}»`)
  })

  it('transforme trois points en points de suspension', () => {
    expect(type('', 'Alors...')).toBe('Alors…')
    expect(type('', 'Alors.')).toBe('Alors.')
    expect(type('', 'Alors..')).toBe('Alors..')
  })

  it('ne transforme pas une suite de plus de trois points', () => {
    expect(frenchTypographyEdit('Alors....', '.')).toBeNull()
  })

  it('transforme « - » en début de paragraphe en tiret de dialogue', () => {
    expect(type('', '- Entrez.')).toBe(`—${NBSP}Entrez.`)
    expect(type('', '– Entrez.')).toBe(`—${NBSP}Entrez.`)
  })

  it('ne transforme pas un tiret au milieu d’une phrase', () => {
    expect(type('Un', '-deux ')).toBe('Un-deux ')
    expect(type('', 'peut-être ')).toBe('peut-être ')
  })

  it('n’altère pas les autres caractères', () => {
    expect(type('', 'Il pleuvait, ce soir-là.')).toBe('Il pleuvait, ce soir-là.')
    expect(frenchTypographyEdit('a', 'b')).toBeNull()
  })

  it('un dialogue complet', () => {
    expect(type('', `- Tu viens?`)).toBe(`—${NBSP}Tu viens${NNBSP}?`)
  })
})
