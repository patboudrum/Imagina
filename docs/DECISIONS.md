# IMAGINA – Journal des décisions (ADR)

## ADR-001 – Electron + React + TypeScript (validé, phase 0)

Choix d'Electron plutôt que Tauri 2, Qt ou Flutter : rendu identique sur Windows et Linux (Chromium), meilleur écosystème d'éditeur riche (ProseMirror), `printToPDF` pour l'export, packaging mature. Inconvénients assumés : poids (~200 Mo), RAM plus élevée. Alternative écartée : Tauri 2 (WebKitGTK sous Linux : risques accents/Wayland).

## ADR-002 – Stockage : dossier-projet avec SQLite comme source de vérité (validé, phase 0)

`MonRoman.imagina/` contenant `project.db` (WAL, transactions), `assets/`, `backups/`. Priorité à l'absence de perte de texte, recherche FTS5, instantanés et statistiques relationnels. Miroir Markdown optionnel pour git. Pas de synchronisation cloud prévue (risque avec SQLite ouvert).

## ADR-003 – Correction : Grammalecte (validé, phase 0)

Léger, hors ligne, JS dans un `worker_thread`. Licence GPL v3 : sans conséquence en usage personnel ; à reconsidérer (isolation en processus séparé, ou LanguageTool LGPL) avant toute distribution. Interface `GrammarProvider` abstraite pour pouvoir changer.

## ADR-004 – Éditeur WYSIWYG en JSON ProseMirror (validé, phase 0)

Les commentaires, notes de bas de page, mentions `@` et décorations de correction se représentent mal en Markdown. Markdown conservé en import/export.

## ADR-005 – Ajustements de phases (validé, phase 0)

Schéma FTS5, `writing_log` et migrations dès la phase 2 ; squelette de la palette de commandes dès la phase 1 ; phase 12 pouvant être scindée.

## ADR-006 – Outillage de la phase 1

- **CommonJS** pour le package (`"type": "commonjs"`) : sortie `out/main/index.js` et preload sandboxé sans ESM ; fichiers de config en `.mts`/`.mjs` quand nécessaire.
- **electron-vite 6 / Vite 8 / Vitest 5 / TypeScript 6 / ESLint 10** (versions installées au moment du développement). Option `baseUrl` supprimée (dépréciée en TS 6) : `paths` seul.
- **Zustand + `persist`** pour les préférences d'interface (thème, inspecteur) avec validation à la lecture : un `localStorage` corrompu ne doit pas empêcher le démarrage. Les préférences durables seront migrées vers la base/les paramètres en phase 2.
- **Polices embarquées** via `@fontsource-variable` (Inter, Literata, licence OFL) : fonctionnement 100 % hors ligne.
- **Menu applicatif supprimé** (`Menu.setApplicationMenu(null)`) : interface épurée ; tout passe par l'UI et la palette de commandes.
- **Cadre de fenêtre natif** conservé en phase 1 (barre de titre système, intégration KDE/Windows) ; une barre de titre personnalisée pourra être évaluée en phase 12.
- **`ELECTRON_RUN_AS_NODE`** retiré par `scripts/run.mjs` et dans le test e2e (voir `PROGRESS.md`).
- **Icônes** : `lucide-react` (ISC), jeu unique.

## Licences des dépendances principales

Electron, React, Vite, Zustand, i18next, Vitest, Playwright, electron-builder : MIT / Apache-2. `lucide-react` : ISC. Polices Inter et Literata : SIL OFL 1.1. Aucune dépendance copyleft à ce stade. Grammalecte (GPL v3) sera ajouté en phase 5 (voir ADR-003).
