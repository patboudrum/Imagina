import type { DatabaseSync } from 'node:sqlite'
import { AppError } from '@shared/errors'

/**
 * Migrations versionnées (PRAGMA user_version). Règles :
 * - ne jamais modifier une migration déjà publiée : en ajouter une nouvelle ;
 * - chaque migration s'exécute dans une transaction (tout ou rien).
 *
 * Les tables des phases futures (statistiques de session…) seront ajoutées par de nouvelles
 * migrations, au fil des phases concernées.
 */
export interface Migration {
  version: number
  name: string
  sql: string
}

const DEFAULT_DOC = '{"type":"doc","content":[{"type":"paragraph"}]}'

/**
 * Catégories créées par la migration 5. Copie FIGÉE (une migration publiée ne change plus) :
 * ne pas la remplacer par les constantes de `@shared/world`, qui peuvent évoluer.
 */
const WORLD_SEED: ReadonlyArray<{
  kind: string
  name: string
  singular: string
  color: string
  questions: readonly string[]
}> = [
  {
    kind: 'character',
    name: 'Personnages',
    singular: 'Personnage',
    color: '#b5683d',
    questions: [
      'Comment s’est passée l’enfance de ce personnage ?',
      'Quelle est sa famille, et quels liens ce personnage entretient-il avec elle ?',
      'Quelles valeurs défend ce personnage ?',
      'Quel secret ce personnage cache-t-il ?',
      'Quelles sont ses habitudes et ses manies ?',
      'Quelle est sa façon de parler (vocabulaire, tics de langage, accent) ?',
      'De quoi ce personnage a-t-il peur ?',
      'Que désire ce personnage plus que tout ?',
      'Quel est son plus grand regret ?',
      'Qui sont ses amis, et qui sont ses ennemis ?',
      'Quel est son métier, et qu’en pense-t-il ?',
      'À quoi ressemble une journée ordinaire pour ce personnage ?'
    ]
  },
  { kind: 'place', name: 'Lieux', singular: 'Lieu', color: '#6b8fb5', questions: [] },
  { kind: 'object', name: 'Objets', singular: 'Objet', color: '#7a9e6b', questions: [] }
]

const sqlText = (value: string): string => `'${value.replace(/'/gu, "''")}'`

const WORLD_SEED_SQL = WORLD_SEED.map((c, position) => {
  const questions = JSON.stringify(c.questions.map((label, i) => ({ id: `q${i + 1}`, label })))
  return `INSERT INTO entity_category (kind, name, singular, color, position, questions)
        VALUES (${sqlText(c.kind)}, ${sqlText(c.name)}, ${sqlText(c.singular)}, ${sqlText(c.color)}, ${position}, ${sqlText(questions)});`
}).join('\n      ')

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'schéma initial : projet, statuts, plan, journal d’écriture, index plein texte',
    sql: `
      CREATE TABLE project (
        id          INTEGER PRIMARY KEY CHECK (id = 1),
        title       TEXT NOT NULL,
        author      TEXT NOT NULL DEFAULT '',
        genre       TEXT NOT NULL DEFAULT '',
        kind        TEXT NOT NULL DEFAULT 'novel' CHECK (kind IN ('novel', 'short_story')),
        synopsis    TEXT NOT NULL DEFAULT '',
        word_goal   INTEGER CHECK (word_goal IS NULL OR word_goal >= 0),
        language    TEXT NOT NULL DEFAULT 'fr',
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );

      CREATE TABLE status (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        name      TEXT NOT NULL,
        color     TEXT NOT NULL,
        position  INTEGER NOT NULL
      );

      INSERT INTO status (name, color, position) VALUES
        ('Idée',         '#9a8f80', 0),
        ('Plan',         '#6b8fb5', 1),
        ('Premier jet',  '#d19a3f', 2),
        ('En révision',  '#b5683d', 3),
        ('Révisé',       '#7a9e6b', 4),
        ('Terminé',      '#3d7a4a', 5);

      CREATE TABLE node (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        parent_id     INTEGER REFERENCES node(id) ON DELETE CASCADE,
        kind          TEXT NOT NULL CHECK (kind IN ('part', 'chapter', 'scene')),
        position      INTEGER NOT NULL,
        title         TEXT NOT NULL DEFAULT '',
        synopsis      TEXT NOT NULL DEFAULT '',
        notes         TEXT NOT NULL DEFAULT '',
        status_id     INTEGER REFERENCES status(id) ON DELETE SET NULL,
        content_json  TEXT NOT NULL DEFAULT '${DEFAULT_DOC}',
        content_text  TEXT NOT NULL DEFAULT '',
        word_count    INTEGER NOT NULL DEFAULT 0,
        char_count    INTEGER NOT NULL DEFAULT 0,
        trashed_at    TEXT,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      );
      CREATE INDEX node_parent ON node (parent_id, position);

      -- Journal d'écriture : un enregistrement par jour local (delta réellement écrit).
      CREATE TABLE writing_log (
        day            TEXT PRIMARY KEY,
        words_added    INTEGER NOT NULL DEFAULT 0,
        words_removed  INTEGER NOT NULL DEFAULT 0,
        chars_added    INTEGER NOT NULL DEFAULT 0,
        chars_removed  INTEGER NOT NULL DEFAULT 0,
        updated_at     TEXT NOT NULL
      );

      CREATE TABLE setting (
        key    TEXT PRIMARY KEY,
        value  TEXT NOT NULL
      );

      -- Index plein texte (contenu externe = table node), insensible à la casse et aux accents.
      CREATE VIRTUAL TABLE node_fts USING fts5(
        title, synopsis, notes, content_text,
        content = 'node', content_rowid = 'id',
        tokenize = 'unicode61 remove_diacritics 2'
      );

      CREATE TRIGGER node_fts_ai AFTER INSERT ON node BEGIN
        INSERT INTO node_fts (rowid, title, synopsis, notes, content_text)
        VALUES (new.id, new.title, new.synopsis, new.notes, new.content_text);
      END;

      CREATE TRIGGER node_fts_ad AFTER DELETE ON node BEGIN
        INSERT INTO node_fts (node_fts, rowid, title, synopsis, notes, content_text)
        VALUES ('delete', old.id, old.title, old.synopsis, old.notes, old.content_text);
      END;

      CREATE TRIGGER node_fts_au AFTER UPDATE OF title, synopsis, notes, content_text ON node BEGIN
        INSERT INTO node_fts (node_fts, rowid, title, synopsis, notes, content_text)
        VALUES ('delete', old.id, old.title, old.synopsis, old.notes, old.content_text);
        INSERT INTO node_fts (rowid, title, synopsis, notes, content_text)
        VALUES (new.id, new.title, new.synopsis, new.notes, new.content_text);
      END;
    `
  },
  {
    version: 2,
    name: 'objectif de mots par scène ou chapitre',
    sql: `
      ALTER TABLE node ADD COLUMN word_goal INTEGER CHECK (word_goal IS NULL OR word_goal >= 0);
    `
  },
  {
    version: 3,
    name: 'Cartable : métadonnées, étiquettes, instantanés',
    sql: `
      -- Fiche d'un chapitre ou d'une scène : point de vue, lieu, date dans l'histoire (texte libre).
      ALTER TABLE node ADD COLUMN pov TEXT NOT NULL DEFAULT '';
      ALTER TABLE node ADD COLUMN location TEXT NOT NULL DEFAULT '';
      ALTER TABLE node ADD COLUMN story_date TEXT NOT NULL DEFAULT '';

      CREATE TABLE tag (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        name      TEXT NOT NULL COLLATE NOCASE UNIQUE,
        color     TEXT NOT NULL,
        position  INTEGER NOT NULL
      );

      CREATE TABLE node_tag (
        node_id  INTEGER NOT NULL REFERENCES node(id) ON DELETE CASCADE,
        tag_id   INTEGER NOT NULL REFERENCES tag(id) ON DELETE CASCADE,
        PRIMARY KEY (node_id, tag_id)
      );
      CREATE INDEX node_tag_tag ON node_tag (tag_id);

      -- Instantanés : copies datées du texte d'une scène (restaurables, jamais modifiées).
      CREATE TABLE snapshot (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        node_id       INTEGER NOT NULL REFERENCES node(id) ON DELETE CASCADE,
        label         TEXT NOT NULL DEFAULT '',
        reason        TEXT NOT NULL CHECK (reason IN ('manual', 'before-restore', 'before-merge', 'before-split')),
        content_json  TEXT NOT NULL,
        word_count    INTEGER NOT NULL DEFAULT 0,
        created_at    TEXT NOT NULL
      );
      CREATE INDEX snapshot_node ON snapshot (node_id, created_at);
    `
  },
  {
    version: 4,
    name: 'Correction française : dictionnaire personnel et règles ignorées',
    sql: `
      -- Dictionnaire personnel du projet (noms de personnages, de lieux, mots inventés).
      -- La casse compte : « Aldéran » n'est pas « aldéran ».
      CREATE TABLE dictionary_word (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        word        TEXT NOT NULL UNIQUE,
        source      TEXT NOT NULL DEFAULT 'user' CHECK (source IN ('user', 'world')),
        created_at  TEXT NOT NULL
      );

      -- Règles de grammaire que l'auteur ne veut plus voir signaler dans ce projet.
      CREATE TABLE ignored_rule (
        rule_id     TEXT PRIMARY KEY,
        created_at  TEXT NOT NULL
      );
    `
  },
  {
    version: 5,
    name: 'Monde : catégories, fiches, relations, mentions',
    sql: `
      -- Catégories de fiches (Personnages, Lieux, Objets + catégories de l'auteur).
      -- 'kind' choisit le modèle de fiche ; 'questions' est le questionnaire (JSON).
      CREATE TABLE entity_category (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        kind       TEXT NOT NULL CHECK (kind IN ('character', 'place', 'object', 'custom')),
        name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
        singular   TEXT NOT NULL,
        color      TEXT NOT NULL,
        position   INTEGER NOT NULL,
        questions  TEXT NOT NULL DEFAULT '[]'
      );

      -- Fiche : champs structurés en JSON (clé → texte), tous bornés côté application.
      CREATE TABLE entity (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id  INTEGER NOT NULL REFERENCES entity_category(id) ON DELETE CASCADE,
        parent_id    INTEGER REFERENCES entity(id) ON DELETE SET NULL,
        name         TEXT NOT NULL,
        aliases      TEXT NOT NULL DEFAULT '[]',
        summary      TEXT NOT NULL DEFAULT '',
        fields       TEXT NOT NULL DEFAULT '{}',
        answers      TEXT NOT NULL DEFAULT '{}',
        custom       TEXT NOT NULL DEFAULT '[]',
        timeline     TEXT NOT NULL DEFAULT '[]',
        notes        TEXT NOT NULL DEFAULT '',
        image        TEXT,
        detect       INTEGER NOT NULL DEFAULT 1 CHECK (detect IN (0, 1)),
        trashed_at   TEXT,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL
      );
      CREATE INDEX entity_category_idx ON entity (category_id);
      CREATE INDEX entity_parent_idx ON entity (parent_id);

      CREATE TABLE entity_relation (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        from_id  INTEGER NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
        to_id    INTEGER NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
        label    TEXT NOT NULL DEFAULT '',
        CHECK (from_id <> to_id),
        UNIQUE (from_id, to_id, label)
      );
      CREATE INDEX entity_relation_to ON entity_relation (to_id);

      -- Où apparaît une fiche : données DÉRIVÉES du texte des scènes (liens @ et occurrences
      -- du nom), recalculées à chaque enregistrement ; 'manual' est la seule information saisie.
      CREATE TABLE mention (
        node_id    INTEGER NOT NULL REFERENCES node(id) ON DELETE CASCADE,
        entity_id  INTEGER NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
        linked     INTEGER NOT NULL DEFAULT 0,
        found      INTEGER NOT NULL DEFAULT 0,
        manual     INTEGER NOT NULL DEFAULT 0 CHECK (manual IN (0, 1)),
        PRIMARY KEY (node_id, entity_id)
      );
      CREATE INDEX mention_entity ON mention (entity_id);

      ${WORLD_SEED_SQL}
    `
  },
  {
    version: 6,
    name: 'Recherche : documents, dossiers, fichiers, liens',
    sql: `
      -- Fichiers copiés dans le projet (assets/). 'path' est relatif à assets/.
      CREATE TABLE asset (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        path       TEXT NOT NULL UNIQUE,
        name       TEXT NOT NULL,
        mime       TEXT NOT NULL,
        size       INTEGER NOT NULL,
        sha256     TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE research_folder (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        name      TEXT NOT NULL COLLATE NOCASE UNIQUE,
        position  INTEGER NOT NULL
      );

      -- Document de recherche : note, adresse web, citation, ou fichier (asset_id).
      CREATE TABLE research_item (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        kind        TEXT NOT NULL CHECK (kind IN ('note', 'url', 'quote', 'image', 'pdf', 'text', 'docx', 'file')),
        folder_id   INTEGER REFERENCES research_folder(id) ON DELETE SET NULL,
        title       TEXT NOT NULL,
        body        TEXT NOT NULL DEFAULT '',
        url         TEXT NOT NULL DEFAULT '',
        source      TEXT NOT NULL DEFAULT '',
        caption     TEXT NOT NULL DEFAULT '',
        asset_id    INTEGER REFERENCES asset(id) ON DELETE RESTRICT,
        trashed_at  TEXT,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );
      CREATE INDEX research_item_folder ON research_item (folder_id);

      -- Les étiquettes sont celles du projet (table 'tag', communes au Cartable).
      CREATE TABLE research_item_tag (
        item_id  INTEGER NOT NULL REFERENCES research_item(id) ON DELETE CASCADE,
        tag_id   INTEGER NOT NULL REFERENCES tag(id) ON DELETE CASCADE,
        PRIMARY KEY (item_id, tag_id)
      );
      CREATE INDEX research_item_tag_tag ON research_item_tag (tag_id);

      -- Liaison d'un document à un élément du plan (scène, chapitre…) ou à une fiche du Monde.
      CREATE TABLE research_link (
        item_id    INTEGER NOT NULL REFERENCES research_item(id) ON DELETE CASCADE,
        node_id    INTEGER REFERENCES node(id) ON DELETE CASCADE,
        entity_id  INTEGER REFERENCES entity(id) ON DELETE CASCADE,
        CHECK ((node_id IS NULL) <> (entity_id IS NULL))
      );
      CREATE UNIQUE INDEX research_link_node ON research_link (item_id, node_id) WHERE node_id IS NOT NULL;
      CREATE UNIQUE INDEX research_link_entity ON research_link (item_id, entity_id) WHERE entity_id IS NOT NULL;
      CREATE INDEX research_link_node_idx ON research_link (node_id);
      CREATE INDEX research_link_entity_idx ON research_link (entity_id);
    `
  },
  {
    version: 7,
    name: 'Recherche avancée : recherches enregistrées, texte des fichiers, remplacements annulables',
    sql: `
      -- Recherches enregistrées : la requête (JSON validé à la lecture) et l'ordre d'affichage.
      CREATE TABLE saved_search (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL COLLATE NOCASE UNIQUE,
        query       TEXT NOT NULL,
        position    INTEGER NOT NULL,
        created_at  TEXT NOT NULL
      );

      -- Texte extrait des fichiers de recherche (texte, Markdown, Word) pour les retrouver
      -- par leur contenu. Donnée DÉRIVÉE du fichier : recalculable, jamais une saisie.
      CREATE TABLE research_text (
        item_id  INTEGER PRIMARY KEY REFERENCES research_item(id) ON DELETE CASCADE,
        text     TEXT NOT NULL
      );

      -- Remplacements globaux annulables : le contenu d'avant, par élément du plan.
      -- 'after_updated_at' permet de refuser l'annulation d'un élément modifié depuis.
      CREATE TABLE replace_batch (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        search       TEXT NOT NULL,
        replacement  TEXT NOT NULL,
        hits         INTEGER NOT NULL,
        created_at   TEXT NOT NULL,
        undone_at    TEXT
      );

      CREATE TABLE replace_change (
        batch_id          INTEGER NOT NULL REFERENCES replace_batch(id) ON DELETE CASCADE,
        node_id           INTEGER NOT NULL REFERENCES node(id) ON DELETE CASCADE,
        before_title      TEXT,
        before_synopsis   TEXT,
        before_notes      TEXT,
        before_content    TEXT,
        after_updated_at  TEXT NOT NULL,
        PRIMARY KEY (batch_id, node_id)
      );
    `
  },
  {
    version: 8,
    name: 'Statistiques : séances d’écriture (temps actif et écrit par séance)',
    sql: `
      -- Une séance = des enregistrements séparés par des pauses courtes (règle dans
      -- @shared/stats-engine : planSession). 'day' est le jour local du début.
      CREATE TABLE writing_session (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        day             TEXT NOT NULL,
        started_at      TEXT NOT NULL,
        ended_at        TEXT NOT NULL,
        active_seconds  INTEGER NOT NULL DEFAULT 0,
        words_added     INTEGER NOT NULL DEFAULT 0,
        words_removed   INTEGER NOT NULL DEFAULT 0,
        chars_added     INTEGER NOT NULL DEFAULT 0,
        chars_removed   INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX writing_session_day_idx ON writing_session (day);
    `
  },
  {
    version: 9,
    name: 'Export : modèles enregistrés',
    sql: `
      -- Modèles d'export de l'utilisateur : les options (JSON validé à la lecture, jamais de
      -- périmètre) et l'ordre d'affichage. Les modèles intégrés vivent dans le code.
      CREATE TABLE export_template (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL COLLATE NOCASE UNIQUE,
        options     TEXT NOT NULL,
        position    INTEGER NOT NULL,
        created_at  TEXT NOT NULL
      );
    `
  }
]

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0

export function getSchemaVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined
  return row?.user_version ?? 0
}

/**
 * Applique les migrations en attente. Lève `project-too-new` si la base provient d'une
 * version plus récente de l'application (on refuse d'y écrire plutôt que de risquer des dégâts).
 * `migrations` est injectable pour les tests.
 */
export function migrate(db: DatabaseSync, migrations: readonly Migration[] = MIGRATIONS): void {
  const latest = migrations[migrations.length - 1]?.version ?? 0
  const current = getSchemaVersion(db)
  if (current > latest) throw new AppError('project-too-new')

  for (const migration of migrations) {
    if (migration.version <= current) continue
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(migration.sql)
      // user_version est transactionnel : la version n'avance que si la migration réussit.
      db.exec(`PRAGMA user_version = ${migration.version}`)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
}

/** Vrai si des migrations sont en attente (pour sauvegarder avant de migrer). */
export function needsMigration(db: DatabaseSync): boolean {
  const version = getSchemaVersion(db)
  return version > 0 && version < LATEST_VERSION
}
