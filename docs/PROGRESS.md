# IMAGINA – Avancement

> Lire ce fichier en premier à chaque nouvelle session, puis `docs/ARCHITECTURE.md` et `docs/DECISIONS.md`.

## État actuel

- **Phase en cours : aucune.** Phase 12b (Import) terminée, **en attente du feu vert** pour la 12c. La phase 12 (Finition) est **scindée en trois** (ADR-019, validé) : **12a** Paramètres + raccourcis personnalisables ✅ ; **12b** import DOCX / Markdown / TXT + restauration d'une archive ✅ ; **12c** performance (bundle), accessibilité, polissage.

## Phases

| Phase                        | État                                             |
| ---------------------------- | ------------------------------------------------ |
| 0 – Analyse et proposition   | ✅ Terminée (choix validés, voir `DECISIONS.md`) |
| 1 – Fondations               | ✅ Terminée                                      |
| 2 – Données et projets       | ✅ Terminée                                      |
| 3 – Éditeur                  | ✅ Terminée                                      |
| 4 – Cartable                 | ✅ Terminée                                      |
| 5 – Correction française     | ✅ Terminée                                      |
| 6 – Monde                    | ✅ Terminée                                      |
| 7 – Recherche (doc)          | ✅ Terminée                                      |
| 8 – Recherche avancée        | ✅ Terminée                                      |
| 9 – Sans distraction         | ✅ Terminée                                      |
| 10 – Statistiques            | ✅ Terminée                                      |
| 11 – Export                  | ✅ Terminée                                      |
| 12a – Paramètres, raccourcis | ✅ Terminée                                      |
| 12b – Import                 | ✅ Terminée                                      |
| 12c – Perf., accessibilité   | ⏳                                               |
| 13 – Packaging               | ⏳                                               |
| 14 – IA optionnelle          | ⏳                                               |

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

## Phase 3 – Éditeur (terminée)

Livré :

- **Éditeur riche TipTap / ProseMirror** (ADR-010) remplaçant la zone de texte provisoire : gras, italique, souligné, titres 1 à 3, citations, listes à puces/numérotées, saut de ligne, **séparateur de scène** (`* * *`, bouton, `Ctrl+Alt+Entrée`, ou « \*\*\* » + espace). Contenu stocké en JSON ProseMirror (même colonne `content_json`) ; les documents de la phase 2 s'ouvrent tels quels.
- **Sécurité des données** : une scène illisible n'ouvre **jamais** une page blanche modifiable (échec de lecture → message + « Réessayer » ; structure inconnue → texte brut affiché avec avertissement). Rien n'est enregistré tant que l'auteur n'a pas écrit. L'enregistrement automatique, le vidage forcé (changement de scène, fermeture du projet ou de la fenêtre) et l'`Autosaver` de la phase 2 sont réutilisés.
- **Annuler / rétablir** (`Ctrl+Z`, `Ctrl+Maj+Z`) : profondeur illimitée en pratique, par scène (l'historique repart à zéro au changement de scène).
- **Typographie française à la frappe** (activable/désactivable, réglage global) : apostrophe courbe ’, guillemets « » (`"` ou `<<`/`>>`) avec espace fine insécable, espace fine insécable avant `; ! ?` et insécable avant `:`, `...` → `…`, tiret de dialogue `—` (« - » + espace en début de paragraphe), sans toucher aux heures (12:30), adresses ni paramètres d'URL. Chaque correction est un pas d'historique séparé : `Ctrl+Z` l'annule seule.
- **Compteurs en direct** sous le texte : mots, caractères (avec / sans espaces), temps de lecture (230 mots/min). Le total du projet de la barre d'état suit la frappe.
- **Objectifs de mots** : scène (colonne `node.word_goal`, migration v2), séance (réglage local, mesuré depuis l'ouverture du projet), jour (`setting` `goal.daily`, mots nets du `writing_log` du jour local), projet (modifiable). Édition dans l'inspecteur ; progression discrète (barres fines) dans l'inspecteur et la barre d'état.
- **Affichage de l'éditeur** (bouton « curseurs » de la barre d'outils) : police (Literata, Inter, Georgia, système), taille, interligne, largeur de colonne, retrait de paragraphe ; réglages globaux validés à la lecture (stockage local), bouton de réinitialisation.
- **Copier-coller propre** : le schéma ne contient ni couleur, ni police, ni taille ; tout formatage externe hors gras/italique/souligné/titres/listes/citations est écarté au collage (`<hr>` collé → séparateur de scène).
- Palette (`Ctrl+K`) : « Insérer un séparateur de scène », « Activer/désactiver la typographie française ».
- Tests : 133 tests unitaires (dont typographie, chargement sûr, éditeur TipTap sous jsdom, objectifs, migration v2) + 4 tests e2e (dont un parcours complet de l'éditeur riche).

Comment tester manuellement (`npm run dev`) :

1. Ouvrir/créer un projet, Cartable → « Chapitre », « Scène ». Le curseur est déjà dans l'éditeur.
2. Taper `Vraiment? Il dit "oui"... l'heure : midi` : espaces fines avant `?`, guillemets « oui », `…`, apostrophe courbe, espace insécable avant `:`. `Ctrl+Z` annule la dernière correction seulement.
3. Nouveau paragraphe : `- Entrez.` → `— Entrez.` (tiret de dialogue, pas une liste).
4. `Ctrl+B` / `Ctrl+I` / `Ctrl+U`, sélecteur « Paragraphe / Titre », citation, listes, séparateur de scène (bouton ou `Ctrl+Alt+Entrée`).
5. Compteurs sous le texte et dans la barre d'état à chaque frappe ; l'indicateur passe à « Enregistré ».
6. Inspecteur : saisir un objectif pour la scène, la séance, le jour ; barres de progression dans l'inspecteur et la barre d'état.
7. Bouton « curseurs » : changer police, taille, interligne, largeur, retrait ; décocher la typographie française et retaper `Quoi?` : plus de correction.
8. Fermer le projet et le rouvrir : mise en forme, séparateur, objectifs conservés. Collage depuis une page web : texte sans couleurs ni polices.

Hors périmètre (prévu plus tard) : notes de bas de page et commentaires en marge (phase dédiée), mentions `@` (phase 6), correction orthographique (phase 5), thèmes d'éditeur Papier/Sépia (bonus, phase 12), instantanés (phase 4).

## Phase 4 – Cartable (terminée)

Livré :

- **Arborescence complète** (parties, chapitres, scènes) : repliable, **glisser-déposer** (avant / après / dedans, indicateur visuel), **clavier** (↑↓ naviguer, ←→ replier/remonter, `Alt+↑↓` monter/descendre, `Alt+→` mettre dans le précédent, `Alt+←` sortir de son parent, `Entrée` ouvrir, `F2` renommer, `Suppr` corbeille, touche Menu), **menu contextuel** (clic droit ou bouton « … »), renommage sur place, pastille de statut, total de mots des chapitres/parties (somme des descendants). Les dépôts qui violent la hiérarchie sont refusés (une scène ne va pas dans une partie, un élément ne va pas dans ses propres descendants).
- **Création ciblée** : une scène va dans le chapitre sélectionné ou juste après la scène sélectionnée ; un chapitre dans la partie sélectionnée ou après le chapitre courant ; une partie après la partie courante.
- **Dupliquer** (avec descendants, texte, étiquettes, statut ; copie placée juste après ; ne compte pas comme du texte « écrit » dans le journal).
- **Fusionner** avec l'élément suivant du même type : deux scènes → un seul texte avec séparateur de scène (instantané de chacune d'abord, la seconde va à la corbeille) ; deux chapitres/parties → les enfants du second passent à la suite. **Scinder** une scène au curseur (instantané préalable, la nouvelle scène hérite statut, point de vue, lieu, date, étiquettes). Ni l'une ni l'autre ne change le total de mots ni le journal d'écriture.
- **Corbeille** : mise à la corbeille d'un élément avec tout ce qu'il contient, restauration à l'emplacement d'origine (à la racine si le parent a disparu), suppression définitive **avec confirmation et sauvegarde automatique juste avant**, « Vider la corbeille ». Les éléments supprimés sont exclus des totaux et de la recherche.
- **Statuts personnalisables** (créer, renommer, recolorer, réordonner, supprimer — supprimer un statut ne supprime jamais les éléments), **étiquettes** (plusieurs par élément, couleur), **fiche** de chaque élément dans l'inspecteur : statut, étiquettes, point de vue, lieu, date dans l'histoire, synopsis, notes — tous enregistrés automatiquement (mêmes garanties que le texte : délai, réessai, vidage à la fermeture).
- **Quatre modes d'affichage** (sélecteur dans l'en-tête, palette de commandes) : **Écrire** (éditeur), **Cartes** (corkboard : cartes réordonnables, synopsis modifiable directement sur la carte, fil d'Ariane), **Plan** (tableau : titre, statut modifiable, mots, objectif, étiquettes, point de vue, lieu, date, synopsis ; **filtres** texte/type/statut/étiquette/point de vue/lieu et **regroupement** par statut, étiquette, point de vue ou lieu), **Manuscrit** (tout le texte à la suite, en lecture ; « Modifier » ouvre la scène).
- **Instantanés** d'une scène : prendre (nom facultatif), **comparer** au texte actuel (paragraphes ajoutés/retirés, mots modifiés mis en évidence), **restaurer** (le texte actuel est conservé dans un nouvel instantané « Avant restauration »), supprimer. Instantanés automatiques avant fusion et scission.
- **Objectifs de mots** applicables aux chapitres et aux parties (progression = somme de leurs scènes).
- Palette (`Ctrl+K`) : ajouter partie/chapitre/scène, dupliquer, corbeille, fusionner, scinder, instantané, gérer statuts/étiquettes, changer de mode, ouvrir la corbeille.
- Migration **v3** (étiquettes, instantanés, point de vue/lieu/date) : une base v2 est migrée sans toucher à ses données (sauvegarde `pre-migration` d'abord).
- Tests : 239 tests unitaires (dont structure, corbeille, fusion/scission, statuts, étiquettes, instantanés, diff, filtres, composants) + 7 tests e2e (dont 3 parcours Cartable : glisser-déposer réel, clavier, menu contextuel, corbeille, fiche, cartes, tableau, manuscrit, fusion, scission, instantané, réouverture).

Comment tester manuellement (`npm run dev`) :

1. Ouvrir/créer un projet. « Partie », « Chapitre », « Scène » : l'élément apparaît à l'endroit logique selon la sélection.
2. Glisser une scène dans un autre chapitre, ou entre deux scènes (trait d'insertion). Essayer de glisser un chapitre dans une scène : refusé. Au clavier : sélectionner puis `Alt+↓`.
3. Clic droit sur une scène : Renommer, Dupliquer, Fusionner avec le suivant, Scinder (placer d'abord le curseur dans le texte), statut, corbeille.
4. Inspecteur : choisir un statut (pastille dans le plan), « Gérer… » pour créer un statut ou une étiquette, saisir point de vue / lieu / date / synopsis / notes.
5. Mode **Cartes** : cartes du chapitre sélectionné, synopsis éditable, glisser l'en-tête d'une carte pour réordonner. Mode **Plan** : filtrer par statut, regrouper par point de vue. Mode **Manuscrit** : lire tout le texte, « Modifier ».
6. Inspecteur → Instantanés : « Prendre un instantané », modifier la scène, ouvrir la comparaison, « Restaurer cette version ».
7. `Suppr` sur une scène → « Corbeille (1) » sous le plan : Restaurer, ou Supprimer définitivement (confirmation). Fermer et rouvrir le projet : tout est conservé.

Hors périmètre (prévu plus tard) : mentions `@` vers les fiches du Monde (phase 6), recherche plein texte dans l'interface (phase 8), statistiques (phase 10), instantanés automatiques périodiques (non prévus), thèmes Papier/Sépia (phase 12).

## Phase 5 – Correction française (terminée)

Livré :

- **Grammalecte 2.3.0** (GPL-3.0, ADR-012) exécuté dans un **`worker_thread`** derrière l'interface abstraite `GrammarProvider` : la frappe n'est jamais ralentie (vérification asynchrone, après une pause de 0,7 s, uniquement pour les paragraphes **nouveaux ou modifiés**). Chargement paresseux (≈ 0,3 s), démarrage anticipé à l'ouverture du projet. Un plantage ou un blocage du moteur (délai de 30 s) ne touche jamais l'application : le moteur redémarre à la demande, et on renonce après 3 plantages en une minute.
- **Soulignements dans l'éditeur** (décorations ProseMirror, jamais enregistrées dans le texte ni dans l'historique d'annulation) : **orthographe** (ondulé rouge), **grammaire** (ondulé bleu), **style et typographie** (pointillé ambre) — distingués par la couleur ET par la forme du trait. Les soulignements suivent le texte pendant la frappe et disparaissent dès que le mot signalé change.
- **Menu d'une remarque** (clic droit, ou `Alt+Entrée` au clavier) : explication, suggestions (orthographe : chargées à la demande), « Ajouter au dictionnaire », « Ignorer cette remarque » (cette occurrence, jusqu'à la fermeture du projet), « Ignorer cette règle dans ce projet ». `F8` / `Maj+F8` : remarque suivante / précédente.
- **Panneau « Correction »** dans l'inspecteur : réglage global et réglage du projet, liste des remarques de la scène (aller à, remplacer par la première suggestion), accès au dictionnaire.
- **Dictionnaire personnel par projet** (migration **v4**, table `dictionary_word`, la casse compte ; une expression est découpée en mots), **règles ignorées par projet** (`ignored_rule`), **catégories de contrôle activables par projet** (35 catégories de Grammalecte, regroupées : typographie, majuscules, ponctuation, mots, grammaire, style — dont _Populaire_, _Pléonasmes_, _Répétitions_). Tout est dans la base du projet (sauvegardé, restauré, copié avec lui). Dialogue « Dictionnaire et règles… ».
- **Activation globale** (réglage local, tous projets) **et par projet** ; palette (`Ctrl+K`) : activer/désactiver la correction (global ou projet), remarque suivante/précédente, dictionnaire et règles, « Ajouter la sélection au dictionnaire ».
- **Époque des résultats** : tout changement de dictionnaire, de règles, de catégories ou redémarrage du moteur invalide les résultats ; un résultat calculé avant le changement est reconnu (époque relevée avant l'envoi) et écarté.
- Le correcteur orthographique de Chromium reste désactivé : les soulignements sont ceux de Grammalecte.
- Tests : 369 tests unitaires (dont le moteur réel, la préparation du texte, le fournisseur avec faux worker — plantage, redémarrage, blocage, échec de chargement —, le stockage, le service, la validation, le plugin de l'éditeur avec un faux vérificateur, le menu, le panneau, le dialogue) + 9 tests e2e (dont 2 parcours de correction dans l'application construite, avec le vrai worker).

Comment tester manuellement (`npm run dev`) :

1. Ouvrir/créer un projet, ajouter une scène, taper `Je suit content de voir Xyzqorn et du poisonn.` puis faire une pause : `suit` souligné en bleu, `Xyzqorn` et `poisonn` en rouge (la première fois, comptez moins d'une seconde pour le chargement du moteur).
2. Clic droit sur `poisonn` : suggestions (« poisson »…) ; choisir « poisson » : le mot est remplacé. Clic droit sur `Xyzqorn` → « Ajouter au dictionnaire » : le soulignement disparaît.
3. Clic droit sur `suit` → « suis ». Autre faute de grammaire → « Ignorer cette règle dans ce projet ».
4. Inspecteur → section **Correction** : liste des remarques, cases à cocher, « Dictionnaire et règles… » (retirer un mot, réactiver une règle, activer _Répétitions dans le paragraphe_, couper _Langage populaire_).
5. Clavier : `F8` va à la remarque suivante, `Alt+Entrée` ouvre son menu, `Échap` le ferme.
6. Décocher « Corriger dans ce projet » : plus aucun soulignement ; recocher : ils reviennent.
7. Fermer puis rouvrir le projet : dictionnaire, règles ignorées et catégories sont conservés. `Ctrl+K` → « correction » : commandes de la palette.

Hors périmètre (prévu plus tard) : ~~alimentation automatique du dictionnaire par les fiches du Monde~~ (faite en phase 6), correction dans le manuscrit continu en lecture seule et dans les champs de fiche (synopsis, notes), thésaurus et conjugueur de Grammalecte, dictionnaire personnel global à tous les projets.

## Phase 6 – Monde (terminée)

Livré :

- **Fiches** de trois catégories prédéfinies (**Personnages**, **Lieux**, **Objets**) et de **catégories de l'auteur** (créatures, organisations…, avec nom au pluriel/singulier et couleur ; une catégorie ne se supprime que vide, corbeille comprise). Chaque catégorie a un **modèle de fiche** : personnage (rôle, âge, physique, description générale, traits, qualités, défauts, peurs, désirs, motivations, conflits intérieurs, arc narratif), lieu (type, description, ambiance, **lieu englobant** pays → ville → bâtiment), objet (importance, description, propriétaire, historique), catégorie libre (résumé, description). Communs à toutes : **surnoms**, **image** (portrait, carte… copiée dans `assets/world/`, PNG/JPEG/GIF/WebP reconnus à leur signature, 8 Mo), **champs personnalisés** (titre + texte), **chronologie** (quand / quoi), **relations** avec les autres fiches (dans les deux sens, libellé modifiable), **notes libres**. Tout s'enregistre automatiquement (mêmes garanties que le texte : délai, réessai, vidage à la fermeture) ; une fiche illisible n'affiche jamais de champs vides modifiables.
- **Questionnaire du personnage** : 12 questions prédéfinies, **modifiables par projet** (ajouter, renommer, réordonner, supprimer ; supprimer une question emporte ses réponses après confirmation et sauvegarde automatique).
- **Mentions `@`** dans l'éditeur : taper `@` (début de texte, après une espace ou une ponctuation ouvrante) ouvre un menu des fiches dont le nom ou un surnom correspond (sans accents ni casse) ; ↑↓, Entrée/Tab ou clic relient, Échap ferme. Le lien est une **marque** sur du texte ordinaire (ADR-013) : le texte lié peut être « le vieux comte ». **Ctrl+clic** (ou palette : « Ouvrir la fiche du lien sous le curseur ») ouvre la fiche. Un lien vers une fiche supprimée ou à la corbeille est signalé (trait ondulé) sans toucher au texte.
- **Détection automatique des occurrences** : le nom et les surnoms sont cherchés dans le texte de toutes les scènes (mot entier, casse respectée, élisions et apostrophes courbes reconnues) ; désactivable par fiche (« Repérer le nom dans le texte », utile pour un nom courant comme Rose). Les liens `@` sont comptés à part. Données dérivées recalculées à chaque enregistrement d'une scène et à chaque changement de nom, de surnom ou de restauration d'une fiche.
- **Liens avec les scènes** : inspecteur du Monde « **Apparitions** » (scènes, fil d'Ariane, nombre de liens et de mentions, clic = ouvrir la scène) ; panneau « **Dans cette scène** » de l'inspecteur du Cartable (fiches repérées, ouvrir la fiche, **présence indiquée à la main** pour un personnage présent mais jamais nommé) ; point de vue et lieu proposent les noms des fiches de personnages et de lieux.
- **Dictionnaire du correcteur alimenté** : noms et surnoms des fiches actives sont dans `dictionary_word` avec `source = 'world'` ; ils suivent les renommages, la corbeille, la restauration et la suppression ; un mot ajouté par l'auteur lui reste acquis. Le moteur relit son dictionnaire quand les noms changent.
- **Navigation** : liste groupée par catégorie (lieux fils sous leur parent), **recherche** (nom, surnom, rôle ; sans accents), **filtre** par catégorie, création rapide (nom + catégorie), palette (`Ctrl+K`) : « Nouveau personnage/lieu/objet », « Fiche : <nom> » pour chaque fiche, « Ouvrir la fiche du lien sous le curseur ». **Corbeille** des fiches (restaurer, suppression définitive avec confirmation et sauvegarde préalable, vider).
- Migration **v5** (`entity_category`, `entity`, `entity_relation`, `mention`) : une base v4 est migrée sans toucher à ses données (sauvegarde `pre-migration` d'abord) et reçoit les trois catégories.
- Tests : 455 tests unitaires (dont 42 sur la couche de données du Monde, 16 sur la marque et le menu `@` dans un vrai éditeur TipTap, 28 sur l'interface) + 11 tests e2e (dont 2 parcours du Monde dans l'application construite, avec le vrai moteur de correction).

Comment tester manuellement (`npm run dev`) :

1. Ouvrir/créer un projet, section **Monde** : l'état vide propose de créer un personnage, un lieu ou un objet. Saisir `Aldéran` dans « Nom de la nouvelle fiche » (catégorie Personnage), Entrée.
2. Remplir rôle (suggestions), âge, physique, peurs, une réponse du questionnaire, un surnom (`le comte` + Entrée), une image (« Choisir une image »). Créer un second personnage et un lieu ; sur la fiche de l'un, « Relier à une fiche… » + « sœur de » + Ajouter. Un lieu propose « Fait partie de ».
3. Cartable → une scène : écrire `Le vent se levait. @Ald` : le menu propose la fiche ; Entrée relie. Écrire la suite avec `Port-Brume` et `le comte` sans `@`.
4. Inspecteur → **Dans cette scène** : la fiche liée (« 1 lien @ · 2 mentions »), le lieu repéré dans le texte ; « Indiquer une fiche présente… » ajoute une présence à la main.
5. **Ctrl+clic** sur le lien : la fiche s'ouvre ; inspecteur **Apparitions** : la scène, un clic y retourne.
6. Taper un nom inventé (`Zarvolkien`) : souligné en rouge ; créer une fiche à ce nom : le soulignement disparaît (Inspecteur → Correction → dictionnaire : le mot, source Monde). Mettre la fiche à la corbeille : le soulignement revient.
7. Renommer la fiche : le texte du manuscrit ne change pas. « Mettre à la corbeille » : le lien dans le texte est signalé ; Monde → « Corbeille (1) » → restaurer.
8. « Gérer les questions » (fiche de personnage) ; « + Catégorie » : créer « Créatures », y créer une fiche.

Hors périmètre (prévu plus tard ou non retenu) : **graphe** des relations (liste seulement), **import/export** des fiches (JSON), images multiples par fiche (une seule), création d'une fiche depuis le menu `@` (« créer Untel »), lien d'un passage sélectionné à une fiche, filtre « personnage présent » dans le plan du Cartable (le point de vue et le lieu se filtrent déjà), notes de bas de page et commentaires en marge, recherche plein texte dans les fiches (phase 8), sauvegarde des images dans les archives (phases 7 et 11).

## Phase 7 – Recherche : documentation (terminée)

Livré :

- **Documents de recherche** de huit types : **note**, **adresse web** (titre, adresse, extrait), **citation** (texte, source, adresse), et **fichiers importés** — **image** (PNG, JPEG, GIF, WebP ; légende, zoom), **PDF** (visionneuse intégrée), **texte / Markdown** (aperçu, Markdown rendu), **Word (DOCX)** (aperçu du texte : titres, listes, paragraphes), **autre fichier** (pièce jointe). Le type est reconnu au **contenu** du fichier, jamais à la seule extension (un faux `.png` reste un fichier ; SVG toujours traité comme simple fichier). Chaque document a un titre et, pour les fichiers, une légende / description et des **notes**.
- **Fichiers copiés dans le projet** (`assets/research/<uuid>.<ext>`, écriture temporaire puis renommage, empreinte SHA-256 enregistrée), 100 Mo maximum. **Import** par boîte de dialogue native (plusieurs fichiers) ou par **glisser-déposer** de fichiers du système sur la liste ou la zone centrale ; un fichier refusé (vide, trop gros) n'empêche pas les autres, et un compte rendu s'affiche.
- **Organisation** : **dossiers** (un niveau ; créer, renommer, supprimer sans supprimer les documents ; glisser un document sur un dossier pour l'y ranger), **étiquettes du projet** (les mêmes que celles du Cartable), **recherche** dans la liste (titre, adresse, source, légende, nom du fichier, début du texte ; sans accents ni casse), filtres par dossier / type / étiquette, **tri** (modifiés, ajoutés, titre, type).
- **Liaisons** d'un document à une **scène ou un chapitre** et à une **fiche du Monde** (personnage, lieu, objet…), dans les deux sens : depuis le document (inspecteur « Liens ») ou depuis la scène / la fiche (section « Documents de recherche » de leur inspecteur). Un lien disparaît avec l'élément supprimé définitivement, pas avec la corbeille.
- **Panneau de référence côte à côte** : bouton « Références » (Cartable, mode Écrire), « À côté de l'éditeur » depuis un document ou depuis une scène, ou la palette. Le panneau liste d'abord les documents **liés à la scène en cours**, affiche le document en lecture seule (note, citation, adresse, image avec zoom, PDF paginé, aperçu texte / Word) et n'interrompt jamais l'écriture (l'éditeur n'est pas remonté à l'ouverture du panneau).
- **Corbeille** des documents (restaurer, suppression définitive avec confirmation, **sauvegarde automatique avant**, vider). Le fichier d'un document supprimé définitivement n'est **pas détruit** : il passe dans `assets/trash/` et n'est effacé qu'après **30 jours** (les sauvegardes de la base ne contiennent pas les fichiers) ; si une sauvegarde ancienne est restaurée, le fichier revient en place tout seul.
- **Palette** (`Ctrl+K`) : nouvelle note / lien / citation, importer des documents, afficher/masquer le panneau de référence, et, pour chaque document, « Recherche : <titre> » et « Afficher à côté de l'éditeur : <titre> ».
- Migration **v6** (`asset`, `research_folder`, `research_item`, `research_item_tag`, `research_link`) : une base v5 est migrée sans toucher à ses données (sauvegarde `pre-migration` d'abord).
- **Sécurité** : aucune requête réseau (les adresses sont saisies, jamais téléchargées) ; une adresse n'est acceptée que si elle est en `http(s)` (`javascript:`, `file:`, `data:`… refusés à la saisie **et** à l'ouverture) et s'ouvre dans le navigateur du système ; un fichier n'est jamais exécuté (seulement « Afficher dans le dossier ») ; chemins de fichiers validés par expression (aucun chemin fourni par l'interface) ; nom de fichier nettoyé ; archive DOCX lue en mémoire avec taille décompressée **bornée** ; Markdown transformé en éléments React (jamais de HTML) et liens limités à `http(s)`. **Correctif de sécurité** : un fichier lâché hors d'une zone prévue ne remplace plus l'interface (la navigation de la fenêtre est limitée à la page de l'application, et les événements `drop` sont neutralisés hors zones d'import).
- Tests : 586 tests unitaires (dont 32 sur la couche de données de la Recherche, 7 sur le lecteur ZIP et l'aperçu DOCX, 53 sur l'interface, 32 sur la logique partagée et le Markdown) + 14 tests e2e (dont 2 parcours de la Recherche dans l'application construite : PDF réellement dessiné avec son calque de texte, image, texte, Markdown, Word, glisser-déposer, panneau de référence, réouverture, corbeille et suppression définitive).

Comment tester manuellement (`npm run dev`) :

1. Section **Recherche** : l'état vide propose une note, un lien, l'import. « Note » : titre, texte (enregistré automatiquement).
2. « Lien web » : saisir `exemple.fr/page` puis Tab → l'adresse devient `https://exemple.fr/page` ; `javascript:alert(1)` est refusé avec un message ; « Ouvrir » lance le navigateur du système.
3. « Citation » : texte + source. « Fichiers… » : choisir une image, un PDF, un `.md`, un `.docx`, un `.txt` (ou les glisser dans la fenêtre : un cadre pointillé apparaît).
4. Image : zoom − / + / Ajuster / 100 % (Ctrl + molette). PDF : pages ‹ ›, numéro, zoom, `PageSuiv`/`PagePréc`, texte sélectionnable. Word : le texte s'affiche avec ses titres.
5. « Gérer » les dossiers : créer « Histoire » ; glisser un document de la liste sur la pastille du dossier ; l'inspecteur permet aussi de choisir le dossier ; « Gérer » les étiquettes (communes au Cartable) et filtrer.
6. Inspecteur → **Liens** : « Lier à une scène ou à une fiche… » ; dans le Cartable, la scène liste le document sous « Documents de recherche ».
7. Cartable → bouton **Références** (ou l'icône « à côté de l'éditeur » du document) : le document s'affiche à droite pendant que vous écrivez ; la liste déroulante propose d'abord les documents liés à la scène.
8. « Corbeille » d'un document, restaurer, puis supprimer définitivement (confirmation) : le fichier est dans `assets/trash/` (effacé après 30 jours).

Hors périmètre (prévu plus tard ou non retenu) : **archivage hors ligne d'une page web** et récupération automatique du titre / de l'extrait d'une adresse (l'application ne fait aucune requête réseau — ADR-014 ; on peut importer une page enregistrée par le navigateur comme « fichier »), **fichiers en lien externe** (non copiés), **annotations sur PDF**, dossiers imbriqués, ordre manuel des documents, lecture audio/vidéo intégrée, redimensionnement du panneau de référence (largeur fixe d'environ 42 %), recherche plein texte **dans le corps** des documents (phase 8 ; la recherche de la liste ne porte que sur le début du texte), archive ZIP du projet avec ses fichiers (faite en phase 11).

## Phase 8 – Recherche avancée (terminée)

Livré :

- **Panneau de recherche** (`Ctrl+Maj+F`, bouton loupe de l'en-tête, palette) : volet à droite qui **ne bloque pas l'éditeur** ; la recherche est lancée 0,25 s après la dernière frappe (le texte en cours de frappe est enregistré d'abord). `Entrée` / `Maj+Entrée` dans le champ, **`F3` / `Maj+F3`** n'importe où : occurrence suivante / précédente, en boucle. Sélectionner du texte avant `Ctrl+Maj+F` le reprend comme recherche.
- **Zones** : texte des scènes, plan (titres, synopsis, notes), Monde (nom, surnoms, résumé, champs, questionnaire, champs libres, chronologie, notes), documents de recherche (titre, légende, source, adresse, notes **et contenu des fichiers texte, Markdown et Word**, extrait à l'import et reconstruit tout seul pour les projets plus anciens). Non cherché : le texte des PDF, la corbeille.
- **Options** : respecter la casse, **mot entier**, **expression régulière** (JavaScript, mode `m` : `^` et `$` valent pour chaque ligne), **respecter les accents** (par défaut « é » = « e » = « É », et « œ » = « oe »). Hors mode regex, le texte est cherché tel quel : apostrophes droite et courbe équivalentes, espaces souples (insécables comprises).
- **Filtres** : statut, étiquette, point de vue et lieu (« contient », sans accents), **scènes où apparaît une fiche** (personnage, lieu…), modifié entre deux dates, **portion** (une partie, un chapitre, une scène), **exclusion** d'éléments du plan (bouton œil barré sur un résultat ; exclure un chapitre exclut ses scènes). Les filtres du plan écartent le Monde et les documents (qui n'ont pas de statut ni de place dans le plan) ; le panneau le dit.
- **Résultats** groupés par scène / fiche / document, avec **contexte surligné**, nom du champ, décompte exact (au plus 100 occurrences détaillées par élément, 2 000 au total — message « résultats tronqués » ; un élément n'est jamais coupé en deux). Un clic ouvre la scène **avec l'occurrence sélectionnée** dans l'éditeur (numéro de paragraphe + position, même numérotation que ProseMirror), la fiche, ou le document.
- **Rechercher / remplacer** (bouton « Remplacer ») : texte des scènes **et** titres, synopsis et notes du plan (pas le Monde ni les documents : lecture seule). **Aperçu** en ligne (ancien texte barré, nouveau surligné), case à cocher par occurrence et par élément, groupes `$1`, `$<nom>`, `$&` en mode regex, **confirmation** avec le nombre exact, **sauvegarde `auto` d'abord**, puis une transaction. Les marques sont conservées (gras, italique, **liens `@` vers les fiches** quand l'occurrence est entièrement dans le lien). Seuls les éléments **vus dans l'aperçu et inchangés depuis** sont modifiés (les autres sont comptés et laissés tels quels). Le journal d'écriture et l'objectif du jour ne bougent pas.
- **Annulation** : les 10 derniers remplacements sont listés (« Annuler ») ; chaque élément retrouve son état d'avant, **sauf s'il a été modifié depuis** (compté, laissé tel quel : aucun texte écrit après le remplacement n'est perdu).
- **Recherches enregistrées** (migration **v7**, table `saved_search`) : enregistrer la recherche actuelle (options, zones, filtres), la relancer, la supprimer ; chacune est une commande de la palette (« Recherche enregistrée : … »).
- **Palette** : Rechercher dans le projet, Rechercher et remplacer, Rechercher le texte sélectionné, résultat suivant / précédent, une commande par recherche enregistrée.
- **Sécurité des expressions régulières** : toute recherche et tout remplacement s'exécutent avec un **délai de 4 s** (`vm` + `timeout`) ; une expression à retour arrière catastrophique (`^(a+)+$`) est interrompue (message d'erreur), l'application ne gèle pas (testé en e2e dans Electron).
- **Performance mesurée** (test unitaire, 300 scènes, 360 000 mots) : **≈ 100 ms** sans aucun résultat (tout le texte est parcouru), ≈ 20 ms avec résultats tronqués.

Comment tester :

1. Créer deux scènes contenant « forêt », « Forêt » et « foret ». `Ctrl+Maj+F`, taper `foret` : 3 occurrences ; le bouton « é » (respecter les accents) n'en garde qu'une.
2. Cliquer une occurrence : la scène s'ouvre, le mot est sélectionné ; `F3` passe à la suivante (même dans l'autre scène).
3. Activer `.*` et taper `(` : message « expression régulière non valide ». Taper `^(a+)+$` sur une scène de `aaaa…b` : message « trop de temps », l'application répond.
4. « Remplacer » : saisir `bois`, décocher une occurrence, « Remplacer 2 occurrences », confirmer. Rouvrir les scènes : texte remplacé, mise en forme et liens `@` intacts. « Annuler » dans « Remplacements récents » : tout est remis.
5. Éditer une scène après un remplacement puis annuler : cette scène est laissée telle quelle (message).
6. Filtres : choisir « Dans : Chapitre 2 », un statut, une fiche ; exclure une scène avec l'œil.
7. « Enregistrées » : nommer et enregistrer ; fermer le panneau ; `Ctrl+K` → « Recherche enregistrée : … ».

Hors périmètre (prévu plus tard ou non retenu) : **remplacer dans le Monde et les documents** (les résultats y sont en lecture seule — les champs de fiche sont des JSON, et renommer une fiche a des effets sur la détection et le dictionnaire), recherche dans le **texte des PDF** (demanderait PDF.js dans le processus principal), recherche **à cheval sur deux paragraphes** (la recherche se fait paragraphe par paragraphe), recherche dans le **synopsis du projet**, **index FTS5** pour la recherche avancée (voir ADR-015 : mesuré inutile à cette échelle), résultats « un par un » avec « Remplacer cette occurrence » (on décoche pour exclure), filtre « personnage présent » par texte (c'est la fiche qui est choisie), historique de recherche, **filtre de la liste de la section Recherche** : il ne porte toujours que sur le début des textes (la recherche globale couvre, elle, tout le texte).

## Phase 9 – Mode sans distraction (terminée)

Livré :

- **Entrée / sortie** : `F11`, bouton « agrandir » de l'en-tête du Cartable (vue « Écrire »), palette (« Écrire sans distraction »), `Échap` ou bouton de la barre pour sortir. Il faut une **scène sélectionnée** (sinon un avis l'explique dans la barre d'état) ; le mode se coupe tout seul si la scène disparaît (corbeille…), si l'on change de vue ou de section, ou si l'on demande la recherche (son volet est masqué dans le mode). Jamais mémorisé : l'application démarre toujours en mode normal.
- **Interface épurée** : seule la zone d'écriture reste (barre latérale, plan, inspecteur, barre d'état, en-tête, barre d'outils de l'éditeur, compteurs et panneau de référence masqués ; l'état du panneau de référence est conservé). **La même instance de l'éditeur reste montée** : curseur, historique d'annulation et enregistrement ne sont jamais interrompus.
- **Plein écran** de la fenêtre (option, activée par défaut) ; si le système quitte le plein écran, le mode est quitté aussi.
- **Barre discrète** (titre de la scène, machine à écrire, niveau de focus, thème, réglages, quitter) : invisible pendant l'écriture, elle réapparaît au **mouvement de la souris** (les mouvements nuls, causés par le défilement, sont ignorés), reste visible quand on la survole, quand les réglages sont ouverts ou qu'elle a le focus clavier (`Tab`), et se masque dès qu'on tape.
- **Mode machine à écrire** : la ligne courante reste à ≈ 45 % de la hauteur ; le texte défile à la frappe et aux flèches (pas au clic).
- **Focus** : « Aucun », « Phrase » ou « Paragraphe » — tout le reste est estompé (par décorations, le texte n'est jamais modifié). Phrases découpées par une heuristique française (`lib/sentences.ts`).
- **Réglages** (panneau de la barre) : machine à écrire, focus, police, taille, largeur de colonne (ce sont les réglages d'affichage de l'éditeur, communs), thème clair/sombre/système, **fond** (celui du thème, Sépia, Ardoise), objectif de séance, compteur, sons, plein écran. Stockage local (`imagina-focus`), validé à la lecture.
- **Compteur discret** (mots de la scène en direct, progression de la séance et trait fin en bas d'écran). L'**échec d'enregistrement** reste affiché, même interface masquée.
- **Sons discrets** (désactivés par défaut), synthétisés — aucun fichier : léger bruit de frappe, « toc » pour Entrée, carillon quand l'objectif de séance est atteint.
- Tests : 739 unitaires au total (Vitest) + 1 test e2e (`focus.spec.ts` : masquage, plein écran réel, réapparition de la barre, focus paragraphe et phrase, machine à écrire mesurée, `Échap` / `F11` / sortie par le système, texte intact).

Comment tester manuellement (`npm run dev`) :

1. Ouvrir un projet, sélectionner une scène (vue « Écrire »), appuyer sur **F11** : la fenêtre passe en plein écran, il ne reste que le texte. Une barre apparaît quelques secondes.
2. Écrire : la barre disparaît. Bouger la souris : elle revient. Ses boutons : machine à écrire, focus (clic = Aucun → Phrase → Paragraphe), thème, réglages ⚙, quitter.
3. **Focus** : mettre « Paragraphe » puis « Phrase » ; les autres paragraphes / phrases s'estompent et la mise en évidence suit le curseur (flèches, clic).
4. **Machine à écrire** : écrire une page entière ; la ligne en cours ne descend plus, c'est le texte qui monte.
5. Réglages ⚙ : largeur de colonne, police, taille, fond Sépia / Ardoise, objectif de séance (ex. 50 : un trait de progression grandit en bas ; à 50 mots, le compteur passe au vert), sons (cocher, écrire : léger « tac »).
6. **Échap** (ou F11) : l'interface revient, le texte est intact et enregistré. Essayer aussi de mettre la scène à la corbeille depuis une autre fenêtre… (le mode se ferme) ou d'ouvrir la palette (`Ctrl+K`) : elle reste utilisable dans le mode, `Échap` la ferme sans quitter le mode.

Reste / limites : voir « Problèmes connus » (phase 9).

## Phase 10 – Statistiques (terminée)

Livré (section « Statistiques », trois vues choisies dans le panneau de gauche ; maquette : `WIREFRAMES.md` §11) :

- **Écriture** : une seule **ligne de filtres** au-dessus de tout (période : 7 jours / 30 jours / année / tout / personnalisée ; unité : mots ou signes ; **Exporter**). Carte **Objectif** : pourcentage, barre, mots restants, **fin estimée** au rythme des 30 derniers jours, **date limite** (champ date, retirable), état « dans les temps » / « en retard » (avec le rythme nécessaire) / « dépassée » / « atteint », champs pour l'objectif du projet et l'objectif quotidien. **Chiffres clés** : écrit aujourd'hui (sur l'objectif quotidien), série en cours (et record), moyenne par jour (semaine, mois), meilleur jour. **Graphiques** : barres de l'écrit net (jour, semaine ou mois selon la durée ; ligne d'objectif quotidien ; un jour de coupes descend sous la ligne de base), courbe cumulative, **calendrier de chaleur** (semaines lundi → dimanche, cinq niveaux), **séances** (nombre, temps d'écriture actif, vitesse en mots/h, dernières séances). Info-bulle au survol **et au clavier** (flèches), et **un tableau équivalent à chaque graphique**.
- **Plan** : répartition des mots par **statut** (barre segmentée, légende, tableau), tableau des **chapitres et scènes** (mots ou signes, part, objectif et progression, statut), sans la corbeille.
- **Texte** (manuscrit entier ou un élément) : mots, signes (avec / sans espaces), phrases, paragraphes, longueur moyenne et maximale des phrases, richesse du vocabulaire, temps de lecture, **mots les plus fréquents** (mots-outils écartés) et, en cochant « Afficher les répétitions », **échos** et **expressions de trois mots** répétées.
- **Export CSV** (menu « Exporter ») : journal quotidien (période et unité affichées), séances, plan. `;`, CRLF, UTF-8 avec BOM.
- **Données** : migration 8 (`writing_session`) ; le journal quotidien existait depuis la phase 2. Date limite = réglage du projet. Voir ADR-017.
- Tests : 841 unitaires au total (Vitest : moteur pur, analyse du texte, séances et migration sur base réelle, validation, échelles des graphiques, interface) + 1 test e2e (`stats.spec.ts` : écriture réelle, historique simulé dans la base, objectif et date limite, survol d'une barre, texte, plan, export CSV avec boîte de dialogue remplacée, thèmes) ; les 18 tests e2e du projet passent.
- Rendu contrôlé sur captures d'écran, thèmes clair et sombre.

Comment tester manuellement (`npm run dev`) :

1. Écrire quelques paragraphes dans une scène, puis ouvrir **Statistiques** (barre latérale) : « Aujourd'hui » affiche les mots écrits, la série compte 1 jour. Supprimer du texte puis revenir : le **net** baisse (le chiffre « Aujourd'hui » peut devenir négatif un jour de coupes, et la barre du jour descend sous la ligne de base ; la barre d'état, elle, ne descend jamais sous zéro).
2. Dans la carte Objectif : saisir un **objectif de mots** (ex. 20 000) et une **date limite** : l'état et la fin estimée apparaissent. Changer la période (7 jours, année, personnalisée avec deux dates), l'unité (signes).
3. Survoler les barres et la courbe (ou `Tab` puis flèches) ; cliquer **Tableau** sur une carte pour lire les mêmes valeurs.
4. Vue **Plan** : changer le statut de scènes dans le Cartable, revenir ; la répartition suit. Vue **Texte** : choisir un chapitre dans « Périmètre », cocher « Afficher les répétitions ».
5. **Exporter ▸ Journal quotidien** : choisir un emplacement, ouvrir le CSV dans un tableur.

Reste / limites : voir « Problèmes connus » (phase 10).

## Phase 11 – Export (terminée)

Livré (section « Export » ; maquette : `WIREFRAMES.md` §12 ; décisions : ADR-018) :

- **Formats** : **PDF**, **EPUB 3**, **Word (DOCX)**, **TXT**, **Markdown**, **HTML** (page autonome, sans script ni ressource externe). ODT et RTF : non fournis (optionnels au cahier des charges).
- **Deux modes** : **Brouillon** = mise en forme simple et fixe, avec au choix synopsis, notes, statut, numéros et titres de scène, filigrane « BROUILLON ». **Final** = page de titre, table des matières, numéros de page, en-tête (titre, ou auteur et titre), titres de chapitres (par défaut **tels qu'écrits dans le Cartable** ; en option « Chapitre 3 » ou « Chapitre 3 — Titre » : un titre « Prologue », « Épilogue », « Avant-propos », « Préface », « Postface », « Dédicace », « Remerciements », « Interlude » ou « Annexe » n'est jamais numéroté et ne décale pas la suite ; un titre « Chapitre N » est gardé tel quel et la numérotation continue à partir de N), nouvelle page par chapitre, séparateur de scènes (`* * *`, ligne vide, filet, ornement), police, taille, interligne, justification, retrait, format de page (A4, A5, Lettre), marges, **typographie française** (insécables avant `; : ! ?` et dans les guillemets, `…`, apostrophes, guillemets droits convertis) ; jamais de notes, de synopsis ni de statuts.
- **Périmètre** : tout le manuscrit ou une sélection (arbre à cases à trois états ; « élément ouvert dans le Cartable » en un clic) ; **filtre par statut** (« n'exporter que les chapitres Terminé » : le statut d'une scène est le sien, sinon celui de son chapitre, sinon celui de sa partie ; « sans statut » est un choix). Les chapitres sans scène exportée n'ont pas de titre ; la corbeille est exclue.
- **Aperçu** : le document réel dans un cadre sans aucun droit, à l'échelle de la page, relu après chaque réglage ; 40 premières scènes seulement (décompte exact pour le livre entier).
- **Modèles** : 5 intégrés (Manuscrit standard — Word, double interligne, en-tête auteur ; Livre numérique — EPUB avec couverture et sommaire ; Livre imprimé — PDF A5 justifié ; Relecture — PDF brouillon annoté ; Texte brut) et **les vôtres** (migration **v9**, table `export_template`) : enregistrer, remplacer par le même nom, supprimer ; un modèle ne retient pas le périmètre.
- **Couverture** : une image PNG ou JPEG par projet (≤ 10 Mo, reconnue à la signature), copiée dans `assets/export/` ; EPUB (image de couverture déclarée), PDF, DOCX et HTML (première page).
- **PDF** : imprimé par Chromium — numéros de page et en-tête en pied / tête de page (absents de la couverture et de la page de titre), filigrane sur toutes les pages, signets (parties, chapitres), PDF balisé. **DOCX** : styles Word réels (Titre 1 / Titre 2…), table des matières native, première section (couverture, page de titre) sans numéro et numérotation du corps recommençant à 1. **EPUB** : un fichier par partie / chapitre, navigation imbriquée, NCX, métadonnées (titre, auteur, langue, genre, date), couverture.
- **Archive complète du projet** (ZIP, « Sauvegarde complète » dans le panneau de gauche et palette) : base cohérente + `assets/` (images du Monde, documents de recherche, couverture) dans un dossier `Titre.imagina/` prêt à rouvrir, + `LISEZMOI.txt`. Cela **règle le point connu des phases 6 et 7** (fichiers hors des sauvegardes automatiques).
- **Palette** : « Exporter le manuscrit… », « Créer une archive ZIP du projet… ».
- **Fiabilité** : tout fichier est écrit en `.partial` puis renommé (jamais à moitié écrit, un fichier existant n'est jamais abîmé en cas d'échec) ; l'export lit le texte **enregistré** (le texte en cours de frappe est enregistré d'abord) ; une annulation de la boîte de dialogue ne fait rien.
- **Performance mesurée** : 300 000 mots, 300 scènes → composition + écriture en **60 à 105 ms** par format hors PDF, aperçu en 60 ms ; PDF de **303 pages** (144 000 mots) en **0,9 s**.
- Tests : 899 unitaires au total (Vitest : modèle et périmètre, typographie, TXT / Markdown / HTML, DOCX et EPUB (XML bien formé, manifeste et lecture cohérents, `mimetype` en premier et non compressé), écrivain ZIP, archive rouvrable, modèles en base et migration, couverture refusant les faux fichiers, validation, interface, performance) + 2 tests e2e (`export.spec.ts` : aperçu, six formats dont PDF réel relu avec `pdftotext`, brouillon, modèles, statuts, sélection, archive, boîtes de dialogue remplacées ; `export-large.spec.ts` : 150 scènes, PDF de 300 pages) ; les 20 tests e2e du projet passent. DOCX ouvert et converti par **LibreOffice** pour contrôle (couverture, sections, numéros).
- Rendu contrôlé sur captures d'écran (thèmes clair et sombre) et sur les pages du PDF.

Comment tester manuellement (`npm run dev`) :

1. Ouvrir un projet avec quelques scènes, puis **Export** : l'aperçu montre la page de titre et les chapitres ; changer de format et de mode (les réglages proposés changent).
2. **Final**, PDF : cocher « Table des matières », **Exporter en PDF…**, choisir un emplacement, ouvrir le fichier (signets, numéros de page absents de la page de titre). Même chose en **Word** et **EPUB** (ouvrir dans LibreOffice / Calibre / un lecteur numérique).
3. **Brouillon** : cocher synopsis, notes, numéros de scène, filigrane ; l'aperçu les montre ; exporter en PDF.
4. **Périmètre** : « Une sélection », décocher un chapitre (case partielle) ; cocher un statut : seules les scènes correspondantes sont exportées ; un statut sans scène donne « Rien à exporter ».
5. **Couverture** : choisir une image PNG ou JPEG, exporter en EPUB (la couverture apparaît dans la liseuse).
6. **Modèles** : régler, « Enregistrer ces réglages… » (nom), appliquer un autre modèle puis le vôtre ; supprimer.
7. **Archive ZIP** : créer l'archive, la décompresser, ouvrir le dossier `.imagina` dans IMAGINA : texte, fiches et images sont là.

Reste / limites : voir « Problèmes connus » (phase 11).

## Phase 12a – Paramètres et raccourcis (terminée)

Livré (section « Paramètres » de la barre latérale ; maquette : `WIREFRAMES.md` §13 ; décisions : ADR-019) :

- **Section Paramètres** à sept catégories : **Apparence** (thème), **Éditeur** (police, taille, interligne, colonne, retrait, typographie française, avec aperçu en direct), **Sans distraction** (machine à écrire, focus, fond, compteur, sons, plein écran), **Correction** (activation globale et par projet, accès au dictionnaire personnel), **Sauvegardes**, **Raccourcis**, **À propos** (version, « Tout rétablir »). Les panneaux rapides de l'éditeur et du mode sans distraction restent ; ils écrivent dans les mêmes réglages.
- **Sauvegardes** : **fréquence** de la copie automatique (5, 10, 15, 30, 60 min ; 10 par défaut), **copies récentes conservées** (3 à 50 ; 10) et **une copie par jour pendant** N jours (0 à 90 ; 14). Réglages **de l'application** (communs à tous les projets), dans `settings.json` du dossier utilisateur (écriture atomique, lecture tolérante), appliqués **tout de suite** au projet ouvert (minuterie réinstallée). Changer un réglage n'efface **rien** sur-le-champ : la nouvelle rétention joue à la prochaine copie. Pour le projet ouvert : **Sauvegarder maintenant**, **Ouvrir le dossier** des copies, **Vérifier l'intégrité** (`integrity_check` + `foreign_key_check` de SQLite, lecture seule ; les messages techniques sont affichés tels quels en cas d'anomalie).
- **Raccourcis personnalisables** : 21 actions (palette, recherche, occurrence suivante / précédente, sans distraction, aller à chaque section, inspecteur, thème, panneau de référence, nouveau chapitre / scène, instantané, copie de sécurité, remarque suivante / précédente de la correction, Export). Chaque action a jusqu'à **3 combinaisons** : ajouter (enregistrement au clavier réel, `Échap` annule), retirer, rétablir une action ou tout. **Défauts** : `Ctrl+K` et `Ctrl+P` (palette), `Ctrl+Maj+F`, `F3` / `Maj+F3`, `F11`, `Ctrl+1` … `Ctrl+5` (sections), `Ctrl+,` (Paramètres), `Alt+I` (inspecteur), `Alt+R` (référence), `Alt+N` / `Alt+Maj+N` (scène / chapitre), `Alt+S` (instantané), `Ctrl+Maj+S` (copie), `Alt+↓` / `Alt+↑` (remarques), `Ctrl+E` (Export). **Garde-fous** : un conflit est signalé en nommant l'action (bouton « Le reprendre », jamais de remplacement muet) ; les combinaisons réservées au texte (`Ctrl+C/V/X/Z/Y/B/I/U/A`, `Ctrl+Maj+B/7/8`, `Ctrl+W/Q`) et `Ctrl+Alt` (AltGr sous Windows) sont refusées ; hors touches F, un modificateur est exigé. Les chiffres sont lus **par leur position** (sur AZERTY, `Ctrl+&` est `Ctrl+1`).
- **La palette** affiche le raccourci de chaque commande, les info-bulles de l'en-tête suivent les raccourcis actuels. `Échap` (sortie du mode sans distraction) n'est pas personnalisable.
- **Version** affichée = celle de `package.json` (injectée à la compilation ; `app.getVersion()` donnerait celle d'Electron hors paquet).
- **Défaut corrigé au passage** (existant depuis la phase 2) : plusieurs copies créées **dans la même seconde** (`…-auto.db`, `…-auto-2.db`…) étaient départagées par l'ordre alphabétique et le nom libéré par l'élagage était réutilisé : au-delà de la rétention, **la copie qu'on venait de créer pouvait être effacée** (ou paraître la plus ancienne à la restauration). Le suffixe est maintenant numérique et croissant, et la taille est lue avant l'élagage. Test de non-régression ajouté.
- Tests : 960 unitaires au total (Vitest : lecture d'un événement clavier, validité, défauts sans conflit, filtrage du stockage, magasin, réglages de sauvegarde, rétention, intégrité, gestionnaire de projet, pages des Paramètres, raccourcis globaux) + e2e `settings.spec.ts` (clavier réel : `Ctrl+,`, réaffectation `Alt+M`, ancien raccourci inactif, conflit, palette, réglages écrits dans `settings.json`, copie manuelle, intégrité, persistance au redémarrage, « Tout rétablir ») ; les 21 tests e2e passent.

Comment tester manuellement (`npm run dev`) :

1. `Ctrl+,` ouvre les **Paramètres** ; `Ctrl+1` revient au Cartable.
2. **Apparence / Éditeur** : changer le thème, la police et la taille ; l'aperçu suit ; retrouver les mêmes réglages dans l'éditeur.
3. **Raccourcis** : « + » à côté de « Aller à : Monde », taper `Alt+M` ; retirer `Ctrl+2` ; vérifier que `Alt+M` ouvre le Monde et que `Ctrl+2` ne fait plus rien ; essayer `Ctrl+K` pour une autre action (conflit) ; ouvrir la palette (`Ctrl+K`) : les raccourcis s'y affichent.
4. **Sauvegardes** : passer la fréquence à 5 minutes ; « Sauvegarder maintenant » puis « Ouvrir le dossier » ; « Vérifier » l'intégrité.
5. **À propos › Tout rétablir** (avec confirmation) : thème, éditeur, mode sans distraction et raccourcis reviennent aux valeurs d'origine ; les projets ne changent pas.

Reste / limites : voir « Problèmes connus » (phase 12a).

## Phase 12b – Import et restauration (terminée)

Livré (maquette : `WIREFRAMES.md` §14 ; décisions : ADR-020) :

- **Importer un manuscrit** (bouton « Importer » du plan du Cartable, ou palette « Importer un manuscrit… ») : un fichier **Word (.docx)**, **Markdown (.md)** ou **texte (.txt)**, choisi dans la boîte native. Un fichier qui n'est pas un vrai `.docx` (même renommé), un ancien `.doc` / `.odt` / `.rtf`, un binaire ou un fichier vide sont refusés avec un message (« enregistrez-le d'abord en .docx »). 64 Mo au plus.
- **Découpage** décidé dans une boîte d'**aperçu** avant toute écriture : niveau de titre qui ouvre un chapitre (les niveaux au-dessus deviennent des **parties**, ceux au-dessous restent des intertitres dans le texte), « une nouvelle scène à chaque séparateur (`* * *`, `---`, `❦`…) », « une nouvelle scène à chaque intertitre » (la scène prend le titre), « repérer les titres écrits à la main » (« Chapitre 3 », « Partie II », « Prologue », numéros romains seuls), **typographie française** (guillemets, apostrophes, espaces insécables ; décochée par défaut). Les réglages sont **proposés d'office** d'après le document (niveau de titre le plus fréquent, titres repérés, séparateurs présents) ; à chaque changement l'aperçu est recalculé. L'aperçu liste parties, chapitres et scènes avec leurs mots et le début du texte, une **case par élément** (écarter un chapitre emporte ses scènes) et les totaux exacts.
- **Ce qui est lu** : Word — styles « Titre 1 » à « Titre 9 » et « Titre » (par nom, par héritage de style et par niveau hiérarchique), gras / italique / souligné, listes à puces et numérotées, citations, sauts de ligne, texte inséré en révision (le texte supprimé est ignoré) ; Markdown — titres `#` et soulignés, citations, listes, règles, gras / italique / `<u>`, liens (le texte est gardé), en-tête YAML ignoré, HTML ignoré ; texte brut — UTF-8 (avec ou sans BOM), UTF-16 ou Windows-1252 (signalé), une ligne = un paragraphe, sauf texte « à retour à la ligne forcé » dont les lignes sont rejointes. **Avertissements** : images, notes de bas de page (non importées), tableaux (importés comme paragraphes), encodage.
- **Rien d'existant n'est modifié** : tout est ajouté **à la fin** du plan (ou à la fin d'une partie existante, si l'import ne crée pas de parties), dans **une seule transaction** (tout ou rien), après une **copie de sécurité** `auto`. Les éléments créés n'apparaissent ni dans le journal d'écriture ni dans l'objectif du jour (importer n'est pas écrire). Le texte en cours de frappe est enregistré d'abord. L'import **refait son calcul** : l'aperçu n'est qu'une vue ; un seul import est en attente à la fois (il disparaît à l'annulation, à la fermeture du projet ou du dialogue).
- **Restaurer une archive ZIP** (accueil : « Restaurer une archive… », ou palette) : deux boîtes natives (l'archive, puis le dossier d'accueil) ; le projet est extrait dans un **nouveau** dossier `Titre.imagina` (« Titre (2).imagina » si le nom existe : **aucun projet n'est écrasé**) puis ouvert. L'archive est lue **entrée par entrée** sur le disque (jamais entière en mémoire) ; seuls `project.db` et `assets/` sont extraits, vers des chemins reconstruits par l'application. **Refus net** (rien ne reste sur le disque) : noms absolus, `..`, antislash, lettre de lecteur, caractères interdits sous Windows, liens symboliques, entrées chiffrées ou en double, plus d'un dossier racine, fichier de plus de 1 Gio, total de plus de 8 Gio, plus de 20 000 entrées, ZIP64, somme de contrôle ou taille fausse, base qui ne s'ouvre pas ou n'est pas saine. L'extraction se fait dans un dossier temporaire, renommé seulement une fois la base vérifiée ; disque plein signalé.
- **Erreurs** (français) : `import-unreadable`, `import-empty`, `import-too-large`, `import-expired`, `archive-invalid`, `archive-unsafe`, `archive-too-large`, `disk-full`.
- Tests : 1 014 unitaires au total (Vitest : lecture TXT / Markdown / Word — dont constructions pathologiques —, repérage des titres, plan, exclusion, insertion sur base réelle sans toucher à l'existant ni au journal, partie d'accueil, import expiré, performance (300 000 mots / 600 scènes), lecteur ZIP sur fichier, **12 cas de chemins et d'entrées dangereux**, archive de l'Export rouverte, interface de la boîte) + e2e `import.spec.ts` (Electron réel : import Markdown avec aperçu, case à décocher, séparateurs, refus d'un `.doc`, archive de l'Export puis restauration dans un nouveau dossier, archive illisible refusée sans rien créer). Les **22** tests e2e du projet passent.

Comment tester manuellement (`npm run dev`) :

1. Écrire un fichier `roman.md` : `# Le départ`, un paragraphe, une ligne `* * *`, un second paragraphe, `# Le retour`, un paragraphe. Dans le Cartable : **Importer** → choisir le fichier. L'aperçu montre 2 chapitres et 3 scènes ; décocher « Le retour », décocher « une nouvelle scène à chaque séparateur », cocher « typographie française » : les totaux suivent.
2. **Importer** : les chapitres apparaissent **à la fin** du plan, le texte (gras, italique) est dans les scènes ; ce qui existait n'a pas bougé ; une copie `…-auto.db` est dans `backups/`.
3. Même chose avec un `.docx` écrit sous Word / LibreOffice (styles « Titre 1 », « Titre 2 » : choisir le niveau des chapitres ; les niveaux au-dessus deviennent des parties) et avec un `.txt` contenant « Chapitre 1 », « Chapitre 2 » (cocher « repérer les titres »).
4. Choisir un `.doc` ou un PDF : message d'erreur, rien n'est créé.
5. Section **Export** → « Créer une archive ZIP… » ; fermer le projet ; **Restaurer une archive…** (accueil) : choisir le ZIP, puis un dossier : le projet s'ouvre, texte, fiches et images sont là ; recommencer : un second dossier « (2) » est créé.

Hors périmètre (prévu plus tard ou non retenu) : projets **Scrivener / Ulysses** (formats propriétaires sans spécification publique stable : écartés, « seulement si simple » du cahier des charges), **ODT / RTF / PDF** en entrée, **images, notes de bas de page, commentaires et tableaux** d'un document Word, import **vers une scène existante** (l'import ne crée que de nouveaux éléments), **annulation en un clic** d'un import (voir « Problèmes connus »), import d'un **dossier** de fichiers, reprises de la phase 11 (numéros de page dans la table des matières du PDF, validation `epubcheck`, ODT / RTF) — non faites.

## Problèmes connus / points d'attention

- Les terminaux de VS Code définissent `ELECTRON_RUN_AS_NODE=1`, ce qui empêche Electron de démarrer ; `npm run dev`/`start` passent par `scripts/run.mjs` qui retire la variable. En lançant `electron` à la main, faire `unset ELECTRON_RUN_AS_NODE`.
- Le script `postinstall` d'Electron peut ne pas télécharger le binaire (politique `allowScripts` de npm 11) : exécuter `node node_modules/electron/install.js`.
- Bundle JavaScript du renderer ≈ 1,68 Mo (TipTap/ProseMirror inclus, était 757 Ko) : à examiner en phase 12 (chargement différé de l'éditeur, icônes).
- `node:sqlite` est encore marqué « expérimental » dans la documentation de Node (l'API utilisée est stable en pratique, SQLite 3.53 avec FTS5 vérifié dans Electron 45). Voir ADR-007 pour le plan de repli (`better-sqlite3`).
- Les sauvegardes sont des copies complètes de la base (pas de compression) : à surveiller si des images volumineuses sont un jour stockées dans la base (elles iront dans `assets/`, hors base).
- Aucun verrou inter-processus sur un projet : l'instance unique de l'application empêche l'ouverture simultanée ; un projet synchronisé via un cloud pendant qu'il est ouvert reste déconseillé (ADR-002).
- Non testé sous Windows 11 (aucune machine disponible) ; vérifié sous Fedora (Wayland).
- Le thème « Papier / Sépia » de l'éditeur (bonus) n'est pas encore présent.
- L'historique d'annulation est propre à chaque scène ouverte : il est perdu au changement de scène (le texte, lui, est toujours enregistré).
- Les réglages d'affichage et l'objectif de séance sont stockés dans le navigateur intégré (`localStorage`), communs à tous les projets ; la section Paramètres (phase 12a) les **affiche et les modifie** mais ne les déplace pas (voir ADR-019).
- La typographie ne s'applique qu'à la frappe ; le texte collé ou importé n'est pas corrigé (une commande « corriger la typographie de la scène » pourra venir plus tard).
- Sous Windows, non testé : vérifier le rendu des espaces fines insécables (U+202F) avec Literata.
- `npm audit` signale des vulnérabilités modérées dans des dépendances de développement (outillage de packaging) ; aucune ne concerne TipTap.
- **Pas d'annulation (`Ctrl+Z`) des opérations de structure** (déplacement, fusion, scission…) : le filet de sécurité est la corbeille (suppression), les instantanés automatiques (fusion, scission, restauration) et les sauvegardes. Une pile d'annulation du plan pourra être ajoutée plus tard.
- Le **manuscrit continu est en lecture seule** (ADR-011) : l'écriture reste scène par scène, ce qui garantit qu'un enregistrement ne peut pas écraser une autre scène.
- **Pas de sélection multiple** dans le plan (déplacer/supprimer un élément à la fois) ; le glisser-déposer ne déplie pas automatiquement un chapitre replié survolé.
- Les **instantanés** ne concernent que les scènes, ne sont jamais purgés automatiquement et sont stockés dans la base : à surveiller pour de très gros projets (les sauvegardes sont des copies complètes de la base).
- **Scinder** une scène au milieu d'un mot est possible (le curseur décide) ; le total de mots peut alors varier d'un mot.
- Fusionner deux chapitres ignore leur propre texte (les chapitres n'ont pas de texte propre dans l'interface) ; leurs synopsis, notes et étiquettes sont regroupés.
- Les statuts et étiquettes sont propres à chaque projet (pas de modèle global).
- Le glisser-déposer est testé en e2e avec les événements souris réels de Playwright ; non testé au doigt/stylet.
- Bundle JavaScript du renderer ≈ 1,82 Mo (était 1,68 Mo) : toujours à examiner en phase 12.
- **Correction (phase 5)** : les règles « graphe » de Grammalecte ignorent sa propre liste de règles ignorées ; le filtrage est donc refait dans `engine.ts` sur les résultats. « Ignorer cette règle » porte sur l'identifiant précis de la règle (ex. `g2__conj_je__b2_a1_1`), pas sur tout un groupe : une même erreur de nature voisine peut revenir avec une autre règle.
- Grammalecte fait des **faux positifs** (dialogues, néologismes, langue populaire) : c'est le rôle de « Ignorer », du dictionnaire et des catégories (désactiver _Langage populaire_ pour un dialogue familier). Les noms des fiches du Monde sont ajoutés automatiquement (phase 6) ; les formes dérivées (pluriel, féminin, génitif) d'un nom inventé doivent être ajoutées à part (surnom de la fiche ou dictionnaire).
- Le texte collé n'est vérifié qu'après la pause de frappe habituelle ; un paragraphe de plus de 20 000 caractères n'est pas vérifié (protection du moteur).
- **Empaquetage (phase 13)** : `vendor/grammalecte/` (9 Mo, dont le dictionnaire de 4 Mo) doit être copié dans les ressources de l'application (`extraResources` → `resources/grammalecte`) ; `resolveGrammarVendorDir` le cherche déjà à cet endroit. Les notices de licence (GPL-3.0, MPL-2 pour `dawg.js`) et la vérification de la licence du dictionnaire figurent dans `vendor/grammalecte/SOURCE.md`.
- ESLint et Prettier ignorent `vendor/` (code tiers non modifié, octet pour octet identique à l'extension officielle).
- Les suggestions d'orthographe sont demandées au clic (premier appel après un long repos : quelques dizaines de ms) ; aucune mise en cache des suggestions.
- **Monde (phase 6)** : un **lien `@` est une marque ProseMirror qui référence l'identifiant de la fiche** : un passage copié dans un autre projet garde son identifiant et pointerait vers une fiche sans rapport (ou rien, ce qui est signalé). Les liens vers une fiche supprimée définitivement restent comme texte ordinaire souligné.
- **Détection des occurrences** : casse respectée, mot entier — « Aldéran » est reconnu dans « d'Aldéran » et « Aldéran-le-Grand » (l'apostrophe et le trait d'union séparent les mots), mais ni dans « aldéran » ni dans « Aldérans ». Pluriels et formes dérivées : ajouter un surnom. Un nom de moins de 2 caractères n'est pas cherché. Les homonymes entre fiches (deux « Marie ») sont permis et comptent chacun.
- **Images du Monde** : stockées dans `assets/world/`, **hors de la base** : les sauvegardes automatiques (`VACUUM INTO`) ne les contiennent pas. Copier le dossier du projet les conserve ; l'archive ZIP complète de la phase 11 (section Export) règle ce point. Les fichiers des documents de recherche (phase 7) sont mieux protégés : mis de côté 30 jours avant effacement (voir plus bas). Aucune réduction de taille : une image de 8 Mo est relue en entier (URL `data:`) à chaque affichage de la fiche.
- Les décomptes « scènes » de la liste du Monde sont relus à l'entrée dans la section ; ils peuvent retarder de quelques secondes sur la dernière frappe.
- Une fiche à la corbeille n'est plus reliée aux scènes (ni dans le dictionnaire du correcteur) ; ses relations sont conservées et reviennent à la restauration.

- **Recherche (phase 7)** : les **fichiers importés ne sont pas dans les sauvegardes automatiques** (copies de la base seulement) : copier le dossier du projet, ou créer l'archive ZIP complète (Export, phase 11). Restaurer une sauvegarde **de plus de 30 jours** après la suppression définitive d'un document laisse ce document sans fichier (message « fichier introuvable »). Un fichier de 100 Mo est lu en entier en mémoire pour être affiché (image : URL temporaire ; PDF : copie transmise au moteur).
- **PDF** : une page à la fois (pas de défilement continu) ; sans accès à la bibliothèque de polices et de tables de caractères de PDF.js (`cMaps`, `standard_fonts` non copiées : aucun chargement de fichier par l'interface), un PDF dont les polices ne sont **pas incorporées**, ou en écritures asiatiques à tables externes, peut s'afficher avec des polices de remplacement ; les formulaires et annotations interactives ne sont pas actifs ; un PDF protégé par mot de passe est refusé avec un message.
- **PDF.js et la feuille de style** : la feuille de style complète de PDF.js **ne doit pas être importée** (elle redéfinit des variables globales comme `--sidebar-width` et déforme toute la mise en page) ; seules les règles du calque de texte, adaptées, sont dans `research.css`. À revérifier à chaque mise à jour de `pdfjs-dist` (version 6.5.438 ; bundle séparé de ~0,8 Mo + moteur de 1,3 Mo, chargés à l'ouverture du premier PDF seulement). Le bundle principal du renderer passe à ≈ 2,09 Mo (était 1,82 Mo) : à examiner en phase 12.
- **Aperçu Word** : texte seulement (pas d'images, de tableaux, de notes de bas de page ni de mise en forme) ; paragraphes dans des zones de texte imbriquées possiblement omis ; `.doc` (ancien format) et `.odt` sont des « fichiers » sans aperçu.
- **Adresses web** : validées à la saisie (`http`/`https`, sans espace, 2 000 caractères) ; `localhost:3000` sans schéma est lu comme un schéma inconnu et refusé (écrire `http://localhost:3000`). Aucune vérification que l'adresse existe.
- **Liste de la Recherche** : le filtre texte ne porte que sur le titre, l'adresse, la source, la légende, le nom du fichier et les **300 premiers caractères** du texte ; la recherche dans tout le texte viendra avec l'index plein texte de la phase 8.
- L'état des liens « document ↔ scène / fiche » est relu en entrant dans la section Recherche ; la suppression définitive d'une scène ou d'une fiche retire ses liens en base (cascade), l'interface les reprend à ce moment-là.

- **Recherche avancée (phase 8)** : la recherche lit **le JSON de chaque scène** à chaque requête (pas d'index maintenu) : ≈ 100 ms pour 360 000 mots, mais proportionnel à la taille du texte (≈ 1 s attendue vers 3,5 millions de mots). Si un jour c'est trop, préfiltrer avec FTS5 pour les recherches littérales (ADR-015).
- **Expressions régulières** : syntaxe JavaScript (`u`, `m`), donc `\p{L}` est disponible. Limite de JavaScript : `\b` ne considère comme lettres que `A-Z a-z 0-9 _` ; avec « respecter les accents », `\bété\b` ne trouve donc rien — utiliser l'option « mot entier » (qui, elle, connaît toutes les lettres) ou `(?<![\p{L}])été(?![\p{L}])`. Avec « ignorer les accents » (par défaut), le texte **et le motif** sont dépouillés de leurs accents : `\b` fonctionne, mais `[à-ü]` devient `[a-u]` ; activer « respecter les accents » pour des classes de caractères accentués.
- **Remplacement** : un titre qui deviendrait vide ou dépasserait 300 caractères, un synopsis > 5 000 ou des notes > 200 000 caractères ne sont **pas** modifiés (l'occurrence est ignorée, non comptée). Un remplacement qui contient un saut de ligne crée un saut de ligne dans le paragraphe. L'historique d'annulation de l'éditeur (`Ctrl+Z`) est perdu pour la scène ouverte (elle est rechargée) : l'annulation du remplacement se fait par « Annuler » dans le panneau.
- **Contenu des fichiers** : indexé jusqu'à 2 000 000 de caractères par fichier (le début seulement au-delà) ; stocké dans la table dérivée `research_text` (comptée dans la taille de la base et des sauvegardes).
- La **recherche et le remplacement lisent le texte enregistré** : le texte en cours de frappe est enregistré juste avant (comme pour les autres opérations), jamais l'inverse.
- Les occurrences sont repérées par **numéro de paragraphe** : si on modifie la scène entre la recherche et le clic sur un résultat, le curseur peut tomber à côté (le texte n'est jamais modifié par un clic) ; relancer la recherche (elle l'est dès qu'on modifie la requête).

- **Mode sans distraction (phase 9)** : le **focus « phrase »** repose sur une heuristique (point, `!`, `?`, `…` suivis d'une espace puis d'une majuscule / d'un chiffre / d'un guillemet ou tiret ouvrant ; pas de coupure après `M.`, `Mme`, `etc.`, une initiale ni avant une minuscule). Elle se trompe sur certaines abréviations rares ; l'effet est seulement visuel. Le focus ne s'applique qu'aux paragraphes, titres et séparateurs de scène (pas de finesse dans les listes : chaque élément de liste est un « paragraphe »).
- **Machine à écrire** : le défilement est instantané (pas d'animation) et recentre aussi à la reprise d'une scène ; une marge de ≈ 45 % / 55 % de la hauteur est ajoutée autour du texte pour pouvoir centrer la première et la dernière ligne (la barre de défilement paraît donc très longue).
- **Plein écran** : testé sous Fedora (Wayland / X11 via Playwright) ; sous Windows 11, non testé. Si le gestionnaire de fenêtres refuse le plein écran, le mode fonctionne quand même dans la fenêtre ; décocher « Mettre la fenêtre en plein écran » pour ne jamais le demander. Si la fenêtre était déjà en plein écran avant d'entrer dans le mode, la sortie la rétablit en fenêtre.
- **Échap** quitte le mode sauf quand il sert à fermer autre chose (palette, fenêtre, menu, suggestions `@`, réglages) : l'Échap d'un éditeur ProseMirror est toujours « empêché », l'application regarde donc ce qui est ouvert plutôt que `defaultPrevented`.
- **Sons** : les sons sont générés (Web Audio) et nécessitent un geste de l'utilisateur ; ils ne jouent que dans le texte du mode. Pas de réglage de volume (volontairement bas) ; pas de son sans le mode.
- Les réglages du mode sont, comme ceux de l'éditeur, dans le stockage local de l'interface ; la section Paramètres (phase 12a) les modifie aussi.
- Le **fond** « Sépia / Ardoise » ne s'applique qu'au mode ; le thème clair / sombre choisi reste celui de l'application entière (le bouton thème de la barre agit sur lui).
- Le panneau de **recherche** n'est pas disponible dans le mode (il le quitte) ; le panneau de **référence** non plus (il revient à la sortie, ouvert comme avant).

- **Statistiques (phase 10)** : le **temps d'écriture et la vitesse sont des estimations** (déduites des instants d'enregistrement : pause de plus de 10 minutes = nouvelle séance, intervalles plafonnés à 2 minutes, 30 s créditées à l'ouverture) ; une séance de moins de 2 minutes n'entre pas dans la vitesse. Les séances n'existent **que depuis la phase 10** : l'historique antérieur n'a que les mots par jour. Le **net** d'un jour compte des mots remplacés comme « ajoutés » et « supprimés » : réécrire beaucoup gonfle les deux sans changer le net.
- **Statistiques** : les **séries** ne comptent que les jours de net > 0 ; le jour suit l'horloge locale du poste (changer de fuseau ou d'horloge fausse un jour). Les opérations qui déplacent du texte (fusion, scission, restauration d'instantané, **remplacement global**) ne comptent pas comme écriture.
- **Statistiques** : l'estimation de fin suppose le rythme des 30 derniers jours (zéros compris) ; elle est très sensible après une longue pause. L'objectif et la fin estimée sont toujours en **mots**, quelle que soit l'unité choisie. Le calendrier de chaleur est borné à 53 semaines.
- **Statistiques du texte** : calculées sur le **texte enregistré** (pas sur ce qui est en cours de frappe : l'éditeur est vidé avant), en relisant tout le manuscrit à chaque fois (mesuré : ≈ 0,2 s pour 216 000 mots, ≈ 0,7 s pour 1 million ; ≈ 1,5 s au plus avec le plafond de 12 millions de caractères, au-delà duquel seul le début est analysé), pendant quoi le processus principal est occupé. La liste des mots-outils est modeste (un mot-outil rare peut figurer parmi les fréquents) ; la découpe en phrases est l'heuristique du mode sans distraction. Les formes conjuguées et les pluriels comptent comme des mots distincts (pas de lemmatisation).
- **Statistiques : accessibilité** : un seul arrêt de tabulation par graphique (flèches pour parcourir) ; les tableaux sont l'équivalent complet. Non testé avec un lecteur d'écran. L'export CSV n'inclut pas la répartition par statut ni les statistiques du texte.
- **Export (phase 11)** : **Word n'a pas été testé** (seulement LibreOffice) ni l'EPUB avec `epubcheck` (non installé : la structure est vérifiée par les tests — XML bien formé, manifeste, lecture, `mimetype` — mais pas par le validateur officiel ; à passer avant une publication). Non testé sous Windows 11 (les polices du PDF viennent du système : Times New Roman / Arial / Courier New y remplacent Liberation).
- **Export PDF** : la table des matières n'a **pas de numéros de page** (Chromium ne les calcule pas) ; la numérotation compte la couverture et la page de titre (le corps d'un PDF commence donc à la page 2 ou 3 ; dans le DOCX elle recommence à 1) ; PDF « ordinaire » (pas de PDF/A, pas d'intégration forcée des polices). Pas de césure forcée au-delà de celle du navigateur.
- **Export DOCX** : table des matières **préremplie sans numéros de page** (clic droit › Mettre à jour le champ dans Word) ; filigrane = ligne « BROUILLON » dans l'en-tête (pas diagonal) ; listes écrites avec des puces / numéros saisis (pas de numérotation Word). **EPUB** : pas de polices intégrées (la liseuse choisit), police réglable seulement en « avec / sans empattements / machine à écrire ».
- **Contenu non exporté** : les **commentaires** et **marqueurs de révision** n'existent pas encore dans IMAGINA ; les fiches du Monde et les documents de recherche ne s'exportent pas (hors périmètre ; ils sont dans l'archive complète). Un lien `@` vers une fiche est exporté comme du texte ordinaire.
- **Typographie à l'export** : ne rajoute pas les espaces manquantes (sauf dans les guillemets droits convertis) ; un « : » collé à un mot sans espace reste collé ; les segments de mise en forme (gras / italique) ne changent jamais de longueur.
- **Aperçu** : pas de pagination réelle (une longue feuille) ni de numéros de page ; l'aperçu EPUB / HTML est une colonne de lecture, pas l'affichage d'une liseuse ; l'aperçu TXT / Markdown est le texte exporté.
- **Archive du projet** : **pas de restauration intégrée** (décompresser, puis ouvrir le dossier `.imagina`) ; refus au-delà de 4 Gio ou 65 535 fichiers ; chaque fichier est lu en mémoire (≤ 100 Mo par document de recherche) ; les sauvegardes automatiques n'y sont pas.
- **Couverture** : une seule par projet, PNG ou JPEG (pas de WebP / GIF / SVG), pas de recadrage ; sa taille n'est pas adaptée (une image de 10 Mo est embarquée telle quelle).
- **Paramètres (phase 12a)** : les réglages d'interface (thème, éditeur, mode sans distraction, raccourcis) sont dans le **stockage local** du navigateur intégré (comme avant) : ils ne suivent pas une copie du dossier du projet ni une réinstallation ; seuls les réglages de **sauvegarde** sont dans un fichier (`settings.json`). Pas de **dossier de sauvegarde personnalisé** (les copies restent dans le dossier du projet, ADR-002 ; « Ouvrir le dossier » les montre) ni de langue autre que le français. La rétention des copies **manuelles** (20) et **avant migration** (5) n'est pas réglable.
- **Raccourcis (phase 12a)** : touches utilisables = lettres, chiffres, F1–F12, flèches, `,` `.` `/` (pas Entrée, Tab, Suppr., etc.) ; pas de raccourci à deux temps ; une touche maintenue enfoncée ne répète pas l'action (sauf `F3`). Les raccourcis de l'éditeur (gras, italique, annuler…) et `Échap` ne sont pas personnalisables ; sur Mac, `Ctrl` se lit ⌘ (non testé). Un raccourci peut agir dans une boîte de dialogue ouverte (comme `F3` avant) ; si une action n'a plus de cible (pas de scène ouverte), elle ne fait rien. Un clavier non latin est géré par la position des lettres (non testé).
- **Intégrité** : la vérification parcourt toute la base (quelques dizaines de ms pour un roman de 300 000 mots) pendant que le processus principal est occupé ; elle ne répare rien : en cas d'anomalie, la restauration automatique se fait à l'ouverture suivante si la base est illisible.
- **Import (phase 12b)** : **pas d'annulation en un clic** — pour revenir en arrière, mettre à la corbeille les chapitres créés (un par un, ou la partie qui les contient) ou restaurer la copie `…-auto.db` faite juste avant (Paramètres › Sauvegardes › Ouvrir le dossier ; le texte écrit depuis serait perdu). Le découpage repose sur des **heuristiques** (titres repérés à la main, texte à retour forcé, séparateurs) : l'aperçu sert à les vérifier ; un faux positif se corrige en décochant l'option. Un « Chapitre 3 » repéré reste tel quel (le numéro n'est pas recalculé). Les paragraphes dans des **zones de texte** Word imbriquées peuvent être omis ; les styles de caractère personnalisés (gras défini par un style maison) ne sont pas lus, seulement la mise en forme directe et les styles « Strong » / « Emphasis » ; les listes à plusieurs niveaux sont aplaties ; une liste Markdown dont les lignes commencent par « - » est une liste (et non des dialogues) comme dans le standard. Plafonds : 3 000 éléments créés, 400 000 paragraphes, 20 Mo par scène. Le fichier est lu en entier en mémoire (64 Mo au plus) ; le calcul de l'aperçu se fait dans le processus principal (≈ 1 s pour un roman de 300 000 mots mesuré en test, pendant lequel l'application est occupée).
- **Restauration d'archive (phase 12b)** : seules les archives **d'IMAGINA** (ou un dossier `.imagina` zippé) sont acceptées ; les sauvegardes automatiques et les fichiers temporaires de la base ne sont pas restaurés ; ZIP64 non pris en charge. Un projet d'une version **plus récente** est extrait puis refusé à l'ouverture (message « mettez l'application à jour ») : le dossier créé reste, il pourra être ouvert plus tard. Non testé sous Windows 11 (les noms de fichiers sont validés selon les règles Windows).
- Export : le périmètre (sélection, statuts) n'est pas mémorisé d'une session à l'autre (volontairement : des identifiants du projet n'ont pas à survivre) ; les réglages (format, mode, contenu, mise en page) le sont.

## Prochaine étape : Phase 12c (Finition), puis 13 (Packaging)

**12c – Finition** : performance sur gros projets (le bundle du renderer dépasse 2,4 Mo : chargement différé de l'éditeur et des sections, icônes), accessibilité (lecteur d'écran, navigation au clavier de bout en bout, contrastes, taille de l'interface), thème d'éditeur Papier / Sépia, polissage, tests multiplateformes (Windows 11 / Fedora KDE).
