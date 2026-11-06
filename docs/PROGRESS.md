# IMAGINA – Avancement

> Lire ce fichier en premier à chaque nouvelle session, puis `docs/ARCHITECTURE.md` et `docs/DECISIONS.md`.

## État actuel

- **Phase en cours : aucune.** Phase 1 terminée, **en attente du feu vert** pour la phase 2.

## Phases

| Phase                      | État                                             |
| -------------------------- | ------------------------------------------------ |
| 0 – Analyse et proposition | ✅ Terminée (choix validés, voir `DECISIONS.md`) |
| 1 – Fondations             | ✅ Terminée                                      |
| 2 – Données et projets     | ⏳ À faire                                       |
| 3 – Éditeur                | ⏳                                               |
| 4 – Cartable               | ⏳                                               |
| 5 – Correction française   | ⏳                                               |
| 6 – Monde                  | ⏳                                               |
| 7 – Recherche (doc)        | ⏳                                               |
| 8 – Recherche avancée      | ⏳                                               |
| 9 – Sans distraction       | ⏳                                               |
| 10 – Statistiques          | ⏳                                               |
| 11 – Export                | ⏳                                               |
| 12 – Finition              | ⏳                                               |
| 13 – Packaging             | ⏳                                               |
| 14 – IA optionnelle        | ⏳                                               |

## Phase 1 – Fondations (terminée)

Livré :

- Dépôt git, Electron + electron-vite + React 19 + TypeScript strict, ESLint, Prettier, Vitest, Playwright.
- i18n français (`i18next`), aucune chaîne en dur dans les composants (test automatique des clés).
- Design tokens + thèmes clair / sombre / suivre le système (synchronisé avec le thème natif Electron).
- Polices embarquées hors ligne : Inter (interface), Literata (lecture) – licence OFL.
- Écran d'accueil (états vides soignés ; création/ouverture réelles = phase 2).
- Espace de travail : barre latérale (Cartable, Monde, Recherche, Statistiques, Export, Paramètres), panneau de navigation, zone centrale, inspecteur masquable, barre d'état. La section courante est mémorisée.
- Palette de commandes (Ctrl+K / Ctrl+P) : navigation, thème, inspecteur, accueil.
- Sécurité Electron : `contextIsolation`, `sandbox`, CSP stricte, navigation externe bloquée, instance unique.
- Tests : 17 tests unitaires (Vitest) + 1 test e2e (Playwright/Electron).

Comment tester manuellement : voir `README.md` (`npm run dev`) puis :

1. L'accueil s'affiche en français ; cliquer « Entrer dans l'espace de travail (aperçu) ».
2. Cliquer chaque section de la barre latérale : le titre et l'état vide changent.
3. Bouton thème (barre latérale) : clair → sombre → système ; le choix est conservé au redémarrage.
4. Ctrl+K : taper « monde », Entrée ; Échap ferme la palette.
5. Bouton inspecteur (en haut à droite) : masque / affiche le panneau.
6. Navigation clavier : Tab parcourt les boutons avec un contour de focus visible.

## Problèmes connus / points d'attention

- Les terminaux de VS Code définissent `ELECTRON_RUN_AS_NODE=1`, ce qui empêche Electron de démarrer ; `npm run dev`/`start` passent par `scripts/run.mjs` qui retire la variable. En lançant `electron` à la main, faire `unset ELECTRON_RUN_AS_NODE`.
- Le script `postinstall` d'Electron peut ne pas télécharger le binaire (politique `allowScripts` de npm 11) : exécuter `node node_modules/electron/install.js`.
- Bundle JavaScript du renderer ≈ 720 Ko (non minifié par gzip) : à examiner en phase 12 (découpage, icônes).
- Non testé sous Windows 11 (aucune machine disponible) ; vérifié sous Fedora (Wayland).
- Le thème « Papier / Sépia » de l'éditeur (bonus) n'est pas encore présent.

## Prochaine étape : Phase 2 (Données et projets)

Proposition : schéma SQLite versionné (migrations, FTS5, `writing_log`), création/ouverture de projets, sauvegarde atomique, récupération après crash, sauvegardes rotatives, écran d'accueil réel (projets récents). Un squelette de palette de commandes existe déjà (phase 1), à enrichir en phase 8.
