# IMAGINA – Avancement

> Lire ce fichier en premier à chaque nouvelle session, puis `docs/ARCHITECTURE.md` et `docs/DECISIONS.md`.

## État actuel

- **Phase en cours : aucune.** Phase 2 terminée, **en attente du feu vert** pour la phase 3 (Éditeur).

## Phases

| Phase                      | État                                             |
| -------------------------- | ------------------------------------------------ |
| 0 – Analyse et proposition | ✅ Terminée (choix validés, voir `DECISIONS.md`) |
| 1 – Fondations             | ✅ Terminée                                      |
| 2 – Données et projets     | ✅ Terminée                                      |
| 3 – Éditeur                | ⏳ À faire                                       |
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

Electron + electron-vite + React 19 + TypeScript strict, i18n français, design tokens, thèmes clair/sombre/système, polices embarquées, barre latérale à 6 sections, palette de commandes (Ctrl+K / Ctrl+P), sécurité Electron (contextIsolation, sandbox, CSP).

## Phase 2 – Données et projets (terminée)

Livré :

- **Format de projet** : dossier `Titre.imagina/` contenant `project.db` (SQLite, WAL, `synchronous=FULL`), `assets/` et `backups/`.
- **SQLite intégré** (`node:sqlite`, aucune dépendance native – ADR-007), migrations versionnées (`PRAGMA user_version`, transactionnelles, sauvegarde automatique avant migration), refus des projets créés par une version plus récente.
- **Schéma v1** : `project`, `status` (6 statuts par défaut), `node` (partie/chapitre/scène, JSON ProseMirror + texte brut + compteurs), `writing_log` (delta quotidien ajouts/suppressions), `setting`, index plein texte `node_fts` (FTS5, insensible à la casse et aux accents, maintenu par déclencheurs).
- **Création / ouverture** de projets (boîtes de dialogue natives), **projets récents** (fichier JSON écrit de façon atomique, projets déplacés signalés), un seul projet ouvert à la fois.
- **Plan provisoire** dans le Cartable : ajout de chapitres/scènes, sélection, titre modifiable, compteurs de mots.
- **Enregistrement automatique** (anti-rebond 0,8 s, délai maximal 5 s, réessai après échec, indicateur « Enregistré » dans la barre d'état) via une zone de texte **provisoire** (l'éditeur riche arrive en phase 3).
- **Aucune perte de texte** : transactions SQLite, enregistrement forcé au changement de scène, à la fermeture du projet et à la fermeture de la fenêtre (le processus principal attend l'interface, 4 s maximum), détection de fermeture brutale (`session.clean`) + `integrity_check`.
- **Sauvegardes** (`VACUUM INTO`, écriture temporaire puis renommage) : à l'ouverture (si la dernière a plus d'1 h), toutes les 10 min si le projet a changé, à la fermeture, avant migration, manuelle (palette : « Créer une sauvegarde maintenant »). **Rotation** : 20 manuelles, 5 avant-migration, 10 automatiques récentes + la dernière de chacun des 14 derniers jours.
- **Récupération** : base illisible → restauration de la plus récente sauvegarde saine (le fichier endommagé est conservé en `project.db.corrupt-…`) ; bannière d'information en français.
- Tests : 80 tests unitaires (Vitest, dont arrêt brutal `SIGKILL`) + 3 tests e2e (création/écriture/réouverture, arrêt brutal puis récupération, fermeture de fenêtre avec texte en attente).

Comment tester manuellement (`npm run dev`) :

1. **Nouveau projet** : remplir le titre (le reste est facultatif), « Choisir le dossier et créer », sélectionner un dossier. L'espace de travail s'ouvre, la barre d'état affiche le titre.
2. Cartable : « Chapitre » puis « Scène » (la scène est ajoutée au chapitre sélectionné), cliquer la scène, écrire. L'indicateur passe à « Enregistrement… » puis « Enregistré » ; le compteur de mots (barre d'état et plan) se met à jour. Un objectif saisi à la création s'affiche sous la forme « 12 / 80 000 mots ».
3. Changer le titre de la scène (zone sous l'avertissement), Entrée.
4. Icône « maison » (fermer le projet) → l'accueil liste le projet dans **Projets récents** ; cliquer pour rouvrir : le texte est intact, aucune bannière.
5. **Crash** : écrire, attendre « Enregistré », tuer le processus (`pkill -9 -f electron`), relancer, rouvrir : bannière « IMAGINA ne s'était pas fermé normalement… », texte intact.
6. Fermer la fenêtre pendant la frappe (sans attendre) : à la réouverture le texte est présent, sans bannière.
7. Ctrl+K → « sauvegarde » → Entrée : message « Sauvegarde créée » ; le fichier apparaît dans `Titre.imagina/backups/`.
8. Déplacer/renommer le dossier d'un projet récent : l'entrée est grisée avec « Dossier introuvable » ; le bouton ✕ la retire.

## Problèmes connus / points d'attention

- Les terminaux de VS Code définissent `ELECTRON_RUN_AS_NODE=1`, ce qui empêche Electron de démarrer ; `npm run dev`/`start` passent par `scripts/run.mjs` qui retire la variable. En lançant `electron` à la main, faire `unset ELECTRON_RUN_AS_NODE`.
- Le script `postinstall` d'Electron peut ne pas télécharger le binaire (politique `allowScripts` de npm 11) : exécuter `node node_modules/electron/install.js`.
- Bundle JavaScript du renderer ≈ 757 Ko : à examiner en phase 12 (découpage, icônes).
- `node:sqlite` est encore marqué « expérimental » dans la documentation de Node (l'API utilisée est stable en pratique, SQLite 3.53 avec FTS5 vérifié dans Electron 45). Voir ADR-007 pour le plan de repli (`better-sqlite3`).
- Les sauvegardes sont des copies complètes de la base (pas de compression) : à surveiller si des images volumineuses sont un jour stockées dans la base (elles iront dans `assets/`, hors base).
- Aucun verrou inter-processus sur un projet : l'instance unique de l'application empêche l'ouverture simultanée ; un projet synchronisé via un cloud pendant qu'il est ouvert reste déconseillé (ADR-002).
- Non testé sous Windows 11 (aucune machine disponible) ; vérifié sous Fedora (Wayland).
- Le thème « Papier / Sépia » de l'éditeur (bonus) n'est pas encore présent.
- Fonctions de plan **volontairement absentes** (phase 4) : déplacer/réordonner, supprimer/corbeille (colonne `trashed_at` prête), statuts assignables, étiquettes, instantanés, parties dans l'interface.

## Prochaine étape : Phase 3 (Éditeur)

Proposition : TipTap/ProseMirror (JSON déjà stocké), compteurs en direct, typographie française (espaces insécables, guillemets, tirets, apostrophes), annuler/rétablir, paramètres d'affichage (police, taille, interligne, largeur), objectifs de mots basiques, remplacement de `SceneDraftEditor` en réutilisant l'`Autosaver` et `nodes.saveContent`. Les types de nœuds ProseMirror prévus dans `shared/prosemirror-text.ts` (`sceneBreak`, listes, citations, `hardBreak`) devront rester alignés avec le schéma de l'éditeur.
