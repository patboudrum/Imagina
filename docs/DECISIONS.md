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

## ADR-007 – SQLite via `node:sqlite` plutôt que `better-sqlite3` (phase 2)

Electron 45 embarque Node 24 : `node:sqlite` (SQLite 3.53, FTS5 inclus, vérifié dans Electron et Vitest) évite tout module natif : pas de recompilation par version d'Electron, packaging et CI Windows/Linux simplifiés, tests Vitest identiques à la production. Contrepartie : API marquée « expérimentale » par Node (stable à l'usage) ; l'accès est isolé dans `main/data/` (`DatabaseSync`, `prepare`, `exec`), donc un repli vers `better-sqlite3` ne toucherait que ce dossier. `node:sqlite` n'étant pas dans `builtinModules`, il est déclaré externe dans `electron.vite.config.ts`.

## ADR-008 – Schéma minimal par phase, migrations versionnées (phase 2)

Le schéma v1 ne contient que ce que la phase 2 utilise, plus `writing_log` et FTS5 (ADR-005). Les tables des phases suivantes arrivent par migrations : on évite de figer trop tôt des structures non éprouvées. Migrations transactionnelles, jamais modifiées après publication, sauvegarde `pre-migration` avant d'en appliquer, refus d'ouvrir un projet plus récent que l'application. Index FTS5 à contenu externe (pas de duplication du texte) maintenu par déclencheurs : toute écriture reste cohérente.

## ADR-009 – Fiabilité des données (phase 2)

- WAL + `synchronous=FULL` : une transaction validée survit à une coupure ; une transaction interrompue est ignorée (test `SIGKILL`).
- Sauvegardes par `VACUUM INTO` (cohérentes même base ouverte), écrites en `.partial` puis renommées. Rétention : 20 manuelles, 5 avant-migration, 10 automatiques récentes + 1 par jour sur 14 jours.
- Détection de fermeture brutale par marqueur `session.clean` en base ; vérification d'intégrité complète seulement dans ce cas (ouverture rapide sinon). Base détruite → restauration automatique de la dernière sauvegarde saine, original conservé (`project.db.corrupt-…`) ; jamais de suppression silencieuse.
- Interface : enregistrement après 0,8 s sans frappe, 5 s maximum en frappe continue, réessai toutes les 3 s après échec (le texte reste en mémoire), vidage forcé au changement de scène, à la fermeture du projet et de la fenêtre.
- Journal d'écriture : delta par enregistrement, jour **local** de l'auteur ; suppressions comptées à part (statistiques de la phase 10 : écrit, supprimé, net).
- Les titres des 6 statuts par défaut sont stockés en français dans la base (ce sont des données personnalisables, pas des libellés d'interface).

## ADR-010 – Éditeur TipTap, typographie par plugin, schéma volontairement restreint (phase 3)

- **TipTap 3** (MIT) au-dessus de ProseMirror : conforme à ADR-004 ; StarterKit allégé (pas de code, de lien, de barré, de règle horizontale). Le séparateur de scène est un nœud dédié `sceneBreak` plutôt qu'une règle horizontale.
- **Schéma restreint = copier-coller propre** : seuls les éléments de mise en forme utiles à un manuscrit existent ; couleurs, polices et tailles externes sont écartées au collage par le schéma lui-même.
- **Typographie par `handleTextInput`** et non par règles de saisie (`InputRule`) : une fonction pure testable (`shared/french-typography.ts`) décide, le plugin applique. Priorité supérieure aux règles Markdown pour que « - » + espace soit un tiret de dialogue (la liste reste disponible via la barre d'outils, ou en désactivant la typographie). Espace fine insécable (U+202F) avant `; ! ?` et dans les guillemets, insécable (U+00A0) avant `:` — usage de l'édition française. Les adresses, heures et paramètres d'URL sont exclus.
- **Annulation illimitée** : `depth` quasi infini ; l'historique est par scène (réinitialisé au changement), pour éviter qu'un `Ctrl+Z` modifie une scène non affichée.
- **Aucune page blanche modifiable** : voir ARCHITECTURE (« Chargement sûr »). Un échec de lecture ne doit jamais pouvoir mener à écraser un texte.
- **Objectifs** : `word_goal` par nœud (migration v2, applicable aux chapitres en phase 4), objectif du jour dans `setting` (par projet), objectif de séance en préférence locale (c'est un réglage de l'auteur, pas une donnée du projet). Le « mot du jour » est le net du `writing_log` (ajoutés − supprimés, jamais négatif).
- **Réglages d'affichage globaux** en `localStorage` (validés), comme le thème (ADR-006) ; transfert vers la section Paramètres en phase 12.
- **Correcteur orthographique de Chromium désactivé** dans l'éditeur : les soulignements seront ceux de Grammalecte (phase 5).

## ADR-011 – Cartable : structure atomique, corbeille récupérable, manuscrit en lecture (phase 4)

- **Plan complet renvoyé à chaque opération de structure** plutôt que des différences : quelques centaines de nœuds légers (le texte n'est pas inclus), aucune divergence possible entre l'interface et la base, code plus simple à vérifier.
- **Règles de hiérarchie partagées et revalidées** côté processus principal : l'interface montre ce qui est possible, la base garantit ce qui est permis.
- **Corbeille plutôt que suppression** ; suppression définitive seulement depuis la corbeille, avec confirmation et sauvegarde préalable. Les rangs des éléments supprimés ne sont pas touchés pour une restauration fidèle.
- **Fusion et scission protégées par instantanés** et sans effet sur le journal d'écriture (ni mots « écrits », ni objectif du jour). La fusion de scènes insère un séparateur de scène (le séparateur se supprime en une touche ; l'inverse serait une perte de structure silencieuse).
- **Manuscrit continu en lecture seule** : un éditeur unique sur plusieurs scènes obligerait à répartir chaque modification vers la bonne scène ; une erreur écraserait du texte. L'écriture reste scène par scène (modèle déjà éprouvé), « Modifier » ouvre la scène voulue. Édition continue éventuelle : à reconsidérer après la phase 5.
- **Glisser-déposer HTML5 natif** (aucune dépendance) avec alternative complète au clavier et au menu contextuel (accessibilité). Sur les cartes, seule l'en-tête est déplaçable pour garder la sélection de texte dans le synopsis.
- **Statuts et étiquettes par projet**, supprimer ne supprime jamais d'éléments (`ON DELETE SET NULL` / cascade sur l'association seulement). Étiquettes : nom unique sans tenir compte de la casse.
- **Champs de fiche non rognés** côté processus principal (enregistrement pendant la frappe) ; filtres insensibles à la casse et aux accents.
- **Pas d'annulation des opérations de structure** pour l'instant (corbeille, instantanés et sauvegardes suffisent comme filet) ; à reconsidérer si le besoin se confirme.

## Licences des dépendances principales

Electron, React, Vite, Zustand, i18next, TipTap, ProseMirror, Vitest, Playwright, electron-builder : MIT / Apache-2. `lucide-react` : ISC. Polices Inter et Literata : SIL OFL 1.1. Aucune dépendance copyleft à ce stade. Grammalecte (GPL v3) sera ajouté en phase 5 (voir ADR-003).
