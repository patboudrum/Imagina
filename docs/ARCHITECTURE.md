# IMAGINA – Architecture

## Technologie (validée)

- **Electron** (processus principal Node, interface Chromium) + **TypeScript strict**.
- Interface : **React 19**, **Vite** (via `electron-vite`), **Zustand** (état), **i18next** (i18n), **lucide-react** (icônes).
- Éditeur (phase 3) : **TipTap / ProseMirror**, contenu stocké en JSON ProseMirror.
- Stockage (phase 2) : **dossier-projet SQLite** (`project.db` en WAL, `assets/`, `backups/`), module intégré **`node:sqlite`** (ADR-007), FTS5.
- Correction (phase 5) : **Grammalecte** (JS, `worker_thread`), interface abstraite `GrammarProvider`.
- Tests : Vitest + Testing Library (unitaires), Playwright (e2e Electron).

## Structure des dossiers

```
src/
  main/
    index.ts           Fenêtre, instance unique, fermeture sûre (flush de l'interface → fermeture du projet)
    ipc.ts             Handlers IPC (validation, dialogues natifs, erreurs → Result)
    project-manager.ts Projet ouvert (un seul), récents, sauvegarde périodique (sans Electron)
    data/              Couche de données SANS dépendance à Electron (testable seule)
      database.ts        Ouverture SQLite (WAL, synchronous=FULL, foreign_keys), integrity_check
      migrations.ts      Schéma versionné (PRAGMA user_version), migrate(), refus « projet trop récent »
      project-session.ts Session d'un projet : création/ouverture/récupération, nœuds, contenu, journal, fermeture
      backups.ts         VACUUM INTO, noms, rétention, restauration
      project-folder.ts  Nom de dossier valide Windows/Linux, chemin libre
      recents.ts         Projets récents (JSON validé à la lecture)
      atomic-file.ts     Écriture atomique (tmp + fsync + rename)
  preload/     Pont IPC typé (contextIsolation) → window.imagina
  shared/      Types et logique pure partagés : ipc.ts, project.ts, errors.ts, validation.ts, prosemirror-text.ts, sections.ts
  renderer/
    index.html
    src/
      design-system/  tokens.css (valeurs fixes), themes.css (couleurs clair/sombre), base.css
      i18n/           fr.json + init i18next (français par défaut)
      store/          ui-store.ts (vue, section, thème, inspecteur, palette), project-store.ts (projet ouvert, plan, état d'enregistrement)
      lib/            theme.ts, use-theme.ts, api.ts (window.imagina + unwrap), autosave.ts, flush-registry.ts, outline.ts, format.ts
      components/     composants génériques (ThemeToggle)
      features/       home/, workspace/, commands/, project/ (une feature = un dossier)
tests/
  unit/   Vitest (jsdom)
  e2e/    Playwright (lance l'app construite)
scripts/  run.mjs (retire ELECTRON_RUN_AS_NODE)
docs/     PROGRESS, ARCHITECTURE, DECISIONS, WIREFRAMES
```

Alias : `@renderer/*` → `src/renderer/src/*`, `@shared/*` → `src/shared/*`.

## Conventions

- Aucune chaîne visible en dur : `t('clé')` ; un test vérifie que toutes les clés littérales existent dans `fr.json`.
- Couleurs, espacements, rayons, ombres, durées : uniquement via variables CSS (design tokens). Thème = attribut `data-theme` sur `<html>`.
- Une feature = un dossier avec ses composants et son CSS ; composants petits ; logique pure dans des fichiers `.ts` testables.
- IPC : canaux déclarés dans `src/shared/ipc.ts`, validation des entrées côté main, surface minimale dans le preload.
- Sécurité : `contextIsolation: true`, `sandbox: true`, pas de `nodeIntegration`, CSP stricte, aucune requête réseau.
- Formatage : Prettier (sans point-virgule, guillemets simples) ; ESLint + `typescript-eslint` ; `npm run check` avant chaque livraison.

## Modules actuels

| Module                         | Responsabilité                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------- |
| `main/index.ts`                | Fenêtre, instance unique, thème natif, Wayland (ozone), fermeture sûre                      |
| `main/ipc.ts`                  | Canaux IPC : validation des entrées, dialogues natifs, conversion des erreurs en codes      |
| `main/project-manager.ts`      | Projet ouvert, projets récents, sauvegarde périodique                                       |
| `main/data/project-session.ts` | Toutes les opérations de données d'un projet (transactions)                                 |
| `preload/index.ts`             | Expose `window.imagina` (thème, projets, nœuds, sauvegardes, `onFlushRequest`)              |
| `store/ui-store.ts`            | État d'interface ; persiste thème et inspecteur (validation à la lecture)                   |
| `store/project-store.ts`       | Projet ouvert, plan, sélection, état d'enregistrement, erreurs, avis                        |
| `lib/autosave.ts`              | Enregistrement automatique (anti-rebond, délai max, réessai, flush)                         |
| `lib/flush-registry.ts`        | Enregistrements en attente à vider avant fermeture (projet ou fenêtre)                      |
| `lib/theme.ts`, `use-theme.ts` | Résolution clair/sombre/système, application et synchro native                              |
| `features/home`                | Accueil : nouveau projet (dialogue), ouvrir, projets récents                                |
| `features/workspace`           | Barre latérale, plan provisoire, éditeur provisoire, barre d'état, bannière de récupération |
| `features/commands`            | Palette de commandes (filtre insensible aux accents)                                        |

## Modèle de données (schéma v1, figé en phase 2)

| Table             | Contenu                                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `project`         | Une seule ligne (`id = 1`) : titre, auteur, genre, type (`novel`/`short_story`), synopsis, objectif de mots, langue                                                                                                             |
| `status`          | Statuts d'avancement (nom, couleur, position) ; 6 par défaut, personnalisables en phase 4                                                                                                                                       |
| `node`            | Plan : `kind` (`part`/`chapter`/`scene`), `parent_id`, `position` (rang parmi les frères), titre, synopsis, notes, `status_id`, `content_json` (document ProseMirror), `content_text`, `word_count`, `char_count`, `trashed_at` |
| `writing_log`     | Un enregistrement par **jour local** : mots/caractères ajoutés et supprimés (delta réel)                                                                                                                                        |
| `setting`         | Clé/valeur ; `session.clean` (`true`/`false`) détecte une fermeture brutale                                                                                                                                                     |
| `node_fts` (FTS5) | Index plein texte externe sur `node` (titre, synopsis, notes, texte), `unicode61 remove_diacritics 2`, tenu à jour par déclencheurs                                                                                             |

Hiérarchie : Projet → Partie (racine) → Chapitre (racine ou partie) → Scène (racine ou chapitre) ; contrôlée par `canBeChildOf`. Mots : séparation par espaces (insécables inclus), un « mot » contient une lettre ou un chiffre (tiret de dialogue seul exclu).

Tables **ajoutées plus tard par migrations** (chaque phase crée les siennes) : `tag`/`node_tag`, `snapshot` (phase 4) ; `dictionary_word` (5) ; `entity_category`/`entity`/`entity_relation`/`mention` (6) ; `research_*`/`asset` (7) ; `saved_search` (8) ; `session` (10).

## Données et fiabilité

- **Une écriture = une transaction** (`BEGIN IMMEDIATE`) : contenu, texte brut, compteurs, index plein texte (déclencheurs) et journal d'écriture sont atomiques. Contenu identique → aucune écriture.
- **Cycle de vie** : ouverture → lecture de `session.clean` → (si `false`) `integrity_check` → (si KO ou fichier illisible) restauration de la dernière sauvegarde saine → migrations (sauvegarde `pre-migration` d'abord) → `session.clean = false` → travail → fermeture : sauvegarde si modifié, `session.clean = true`, checkpoint WAL.
- **Fermeture de fenêtre** : le processus principal retient `close`, envoie `app:flush-request`, attend `app:flush-done` (4 s max), ferme le projet, puis ferme la fenêtre. Filet : `will-quit`.
- **Erreurs IPC** : jamais d'exception brute côté interface ; `Result<T>` avec un code (`shared/errors.ts`) traduit via `errors.<code>` dans `fr.json`.
- **Chemins** : `projects.open(path)` n'accepte qu'un chemin présent dans les projets récents ; sinon boîte de dialogue native.

## Extensibilité (IA, phase 14)

Les services futurs (`grammar`, `ai`, `export`…) seront enregistrés comme modules du processus principal derrière des interfaces abstraites (`GrammarProvider`, `AiProvider`), activables globalement et par projet.
