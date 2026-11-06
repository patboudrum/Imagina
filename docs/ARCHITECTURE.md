# IMAGINA – Architecture

## Technologie (validée)

- **Electron** (processus principal Node, interface Chromium) + **TypeScript strict**.
- Interface : **React 19**, **Vite** (via `electron-vite`), **Zustand** (état), **i18next** (i18n), **lucide-react** (icônes).
- Éditeur (phase 3) : **TipTap / ProseMirror**, contenu stocké en JSON ProseMirror.
- Stockage (phase 2) : **dossier-projet SQLite** (`project.db` en WAL, `assets/`, `backups/`), `better-sqlite3`, FTS5.
- Correction (phase 5) : **Grammalecte** (JS, `worker_thread`), interface abstraite `GrammarProvider`.
- Tests : Vitest + Testing Library (unitaires), Playwright (e2e Electron).

## Structure des dossiers

```
src/
  main/        Processus principal : fenêtre, IPC, (plus tard : DB, sauvegardes, workers)
  preload/     Pont IPC typé (contextIsolation) → window.imagina
  shared/      Types et constantes partagés (ipc.ts, sections.ts)
  renderer/
    index.html
    src/
      design-system/  tokens.css (valeurs fixes), themes.css (couleurs clair/sombre), base.css
      i18n/           fr.json + init i18next (français par défaut)
      store/          ui-store.ts (vue, section, thème, inspecteur, palette)
      lib/            theme.ts (pur), use-theme.ts (effets)
      components/     composants génériques (ThemeToggle)
      features/       home/, workspace/, commands/ (une feature = un dossier)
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

## Modules actuels (phase 1)

| Module                         | Responsabilité                                                            |
| ------------------------------ | ------------------------------------------------------------------------- |
| `main/index.ts`                | Fenêtre, instance unique, thème natif, Wayland (ozone), IPC               |
| `preload/index.ts`             | Expose `window.imagina` (`setThemeSource`, `getAppInfo`)                  |
| `store/ui-store.ts`            | État d'interface ; persiste thème et inspecteur (validation à la lecture) |
| `lib/theme.ts`, `use-theme.ts` | Résolution clair/sombre/système, application et synchro native            |
| `features/home`                | Écran d'accueil (états vides)                                             |
| `features/workspace`           | Barre latérale, panneaux, zone centrale, barre d'état                     |
| `features/commands`            | Palette de commandes (filtre insensible aux accents)                      |

## Modèle de données cible (phase 2)

`project`, `node` (partie/chapitre/scène, `content_json` + `content_text`), `status`, `tag`/`node_tag`, `entity_category`/`entity`/`entity_relation`/`mention`, `snapshot`, `research_folder`/`research_item`/`research_link`/`asset`, `writing_log`/`session`, `saved_search`, `dictionary_word`, `setting`, tables FTS5 (`unicode61 remove_diacritics 2`). Détail dans la proposition de la phase 0 ; sera figé dans ce fichier à la phase 2.

## Extensibilité (IA, phase 14)

Les services futurs (`grammar`, `ai`, `export`…) seront enregistrés comme modules du processus principal derrière des interfaces abstraites (`GrammarProvider`, `AiProvider`), activables globalement et par projet.
