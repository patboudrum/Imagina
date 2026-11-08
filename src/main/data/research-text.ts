import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { resolveAssetPath } from './research-files'
import { readDocxPreview, readTextPreview } from './research-preview'
import { getItemFile } from './research-store'

/**
 * Texte des fichiers de recherche (texte, Markdown, Word) pour les retrouver par leur contenu.
 * C'est une donnée DÉRIVÉE du fichier (table `research_text`) : jamais une saisie, recalculable
 * à tout moment. Un fichier illisible a un texte vide (pas de nouvel essai à chaque recherche).
 */

/** Caractères indexés par fichier (au-delà, le début seul est cherché). */
export const INDEXED_CHARS = 2_000_000

function extract(fullPath: string, kind: string, name: string): string {
  if (kind === 'text') return readTextPreview(fullPath, name, INDEXED_CHARS).text
  if (kind === 'docx') {
    const { paragraphs } = readDocxPreview(readFileSync(fullPath), INDEXED_CHARS)
    return paragraphs.map((p) => p.text).join('\n')
  }
  return ''
}

/** Indexe un document fichier (sans effet pour les autres types). Ne lève jamais. */
export function indexResearchItem(db: DatabaseSync, dir: string, itemId: number): void {
  try {
    const file = getItemFile(db, itemId)
    if (!file || (file.kind !== 'text' && file.kind !== 'docx')) return
    const full = resolveAssetPath(dir, file.path)
    let text = ''
    if (full) {
      try {
        text = extract(full, file.kind, file.name)
      } catch {
        text = '' // fichier illisible ou archive invalide : on n'insiste pas
      }
    }
    db.prepare(
      'INSERT INTO research_text (item_id, text) VALUES (?, ?) ON CONFLICT(item_id) DO UPDATE SET text = excluded.text'
    ).run(itemId, text)
  } catch (error) {
    console.error('[imagina] texte du fichier non indexé', error)
  }
}

/** Indexe les documents fichiers qui ne le sont pas encore (projets créés avant la phase 8). */
export function ensureResearchIndex(db: DatabaseSync, dir: string): number {
  const rows = db
    .prepare(
      `SELECT i.id FROM research_item i
        WHERE i.kind IN ('text', 'docx') AND i.asset_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM research_text t WHERE t.item_id = i.id)`
    )
    .all() as { id: number }[]
  for (const row of rows) indexResearchItem(db, dir, row.id)
  return rows.length
}
