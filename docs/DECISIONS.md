# IMAGINA – Journal des décisions (ADR)

## ADR-001 – Electron + React + TypeScript (validé, phase 0)

Choix d'Electron plutôt que Tauri 2, Qt ou Flutter : rendu identique sur Windows et Linux (Chromium), meilleur écosystème d'éditeur riche (ProseMirror), `printToPDF` pour l'export, packaging mature. Inconvénients assumés : poids (~200 Mo), RAM plus élevée. Alternative écartée : Tauri 2 (WebKitGTK sous Linux : risques accents/Wayland).

## ADR-002 – Stockage : dossier-projet avec SQLite comme source de vérité (validé, phase 0)

`MonRoman.imagina/` contenant `project.db` (WAL, transactions), `assets/`, `backups/`. Priorité à l'absence de perte de texte, recherche FTS5, instantanés et statistiques relationnels. Miroir Markdown optionnel pour git. Pas de synchronisation cloud prévue (risque avec SQLite ouvert).

## ADR-003 – Correction : Grammalecte (validé, phase 0)

Léger, hors ligne, JS dans un `worker_thread`. Licence GPL v3 : sans conséquence en usage personnel ; à reconsidérer (isolation en processus séparé, ou LanguageTool LGPL) avant toute distribution. Interface `GrammarProvider` abstraite pour pouvoir changer.

_Mise à jour (phase 5, voir ADR-012)_ : l'auteur a décidé que l'application ne deviendra jamais payante et que toute distribution se ferait sous licence **open source** ; la GPL de Grammalecte n'est donc plus un obstacle et l'option « processus séparé » ou LanguageTool n'est plus nécessaire pour des raisons de licence.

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

## ADR-012 – Correction française : Grammalecte JS vendorisé dans un worker (phase 5)

- **Moteur** : Grammalecte 2.3.0, JavaScript, `worker_thread` (choix confirmé après comparaison avec la version Python — interpréteur à embarquer, serveur local — et LanguageTool — Java, 300 à 500 Mo de mémoire). Aucune dépendance d'exécution supplémentaire, aucun port réseau. Licence : GPL-3.0 ; l'application sera, si elle est distribuée, open source (voir ADR-003).
- **Source du code** : Grammalecte n'est pas sur npm. Les modules du moteur sont extraits de l'extension Firefox officielle (addons.mozilla.org) et **copiés sans modification** dans `vendor/grammalecte/` avec leur licence, l'empreinte SHA-256 de l'archive d'origine et la liste des fichiers conservés (`SOURCE.md`). Seul le dictionnaire `fr-allvars.json` (orthographes classique et rectifiée) est gardé.
- **Chargement** : contexte `vm` isolé reproduisant le chargement du worker officiel, plutôt que le mode `require` de ces fichiers (partiellement maintenu : `self`/`option` non définis, exports incomplets). Le moteur ne voit ni `process`, ni `require`, ni le disque, ni le réseau.
- **Jamais bloquant** : vérification asynchrone après une pause, par paragraphe nouveau ou modifié ; le processus principal relaie sans calculer. Un plantage ou un blocage (30 s) fait redémarrer le moteur à la demande ; abandon après 3 plantages par minute.
- **Soulignements = décorations** ProseMirror : ils ne font pas partie du document (aucune persistance, aucun pas d'historique). Le schéma de l'éditeur n'est pas modifié.
- **Données par projet** (migration v4) : dictionnaire personnel, règles ignorées et catégories de contrôle sont dans `project.db` : un projet reste autonome (sauvegardes, copie, autre machine). Pas de dictionnaire global pour l'instant ; la section Monde (phase 6) alimentera la table (`source = 'world'`).
- **Ignorer** à trois niveaux : cette occurrence (mémoire de session), cette règle (projet), ce mot (dictionnaire du projet). Le moteur ne filtre que ses règles regex : le filtrage des règles ignorées est donc refait sur les résultats.
- **Résultats périmés** : un compteur d'époque (dictionnaire, règles, catégories, redémarrage) relevé avant chaque envoi permet à l'interface d'écarter un résultat calculé avant un changement.
- **Catégories** : les 35 catégories utiles sont listées dans `shared/grammar.ts` avec leur valeur par défaut ; un test les compare aux valeurs du moteur pour détecter une mise à jour qui les changerait. Seuls les écarts sont enregistrés. Quelques catégories ajoutées par Grammalecte mais techniques (`html`, `latex`, `md`, `idrule`) ne sont pas proposées.
- **Accessibilité** : alternative clavier à chaque action de souris (`F8`, `Maj+F8`, `Alt+Entrée`, panneau de remarques) ; trois apparences distinctes par la forme du trait et pas seulement par la couleur.
- **ESLint et Prettier ignorent `vendor/`** (code tiers non modifié).

## ADR-013 – Monde : liens `@` en marque, liens fiches ↔ scènes dérivés, noms dans le dictionnaire (phase 6)

- **Un lien `@` est une marque, pas un nœud** (`mention` + `entityId`). Un nœud en ligne atomique aurait cassé trois invariants : « 1 caractère = 1 position » (correcteur), l'identité entre texte affiché et `content_text` (compteurs, recherche, export), et le texte lié libre (« le vieux comte » → Aldéran). Avec une marque, tout cela reste vrai sans rien changer ; renommer une fiche **ne réécrit jamais le manuscrit**. Coût accepté : un passage copié vers un autre projet garde un identifiant sans rapport (signalé si la fiche n'existe pas ; documenté).
- **Menu `@` maison** plutôt que `@tiptap/suggestion` : aucune dépendance de plus, comportement testé dans un vrai éditeur, état dans le plugin (candidats calculés localement, sans requête pendant la frappe).
- **`mention` = donnée dérivée**, recalculée dans la transaction d'écriture du texte et à chaque changement d'identité d'une fiche. Alternatives écartées : calcul à la demande (coûteux pour compter les scènes de chaque fiche d'une liste) ; recalcul tardif/asynchrone (risque de divergence). La seule saisie de la table est `manual` ; une erreur de calcul ne doit jamais empêcher d'enregistrer le texte (try/catch, journalisé).
- **Détection du nom : mot entier, casse respectée, désactivable par fiche.** Plus de faux positifs que de faux négatifs serait pire pour un romancier (« Rose », « Pierre » en début de phrase) ; les formes dérivées passent par les surnoms. Pas de lemmatisation (dépendance au moteur linguistique, hors périmètre).
- **Modèles de fiche en code, questionnaire en base.** Les champs d'une catégorie (`FIELD_TEMPLATES`) sont stables et traduits par i18n ; le questionnaire est ce que l'auteur veut personnaliser (prompt : « questions prédéfinies et personnalisables »), donc propre à la catégorie et au projet. Les champs libres supplémentaires sont des **paires titre/texte par fiche** (champs personnalisés) plutôt qu'un schéma modifiable : plus simple, aucune migration de données à la modification d'un modèle. Données de fiche en colonnes JSON bornées et validées : la fiche n'est pas interrogée champ par champ (la recherche plein texte viendra en phase 8).
- **Seed figé dans la migration 5** (copie des catégories et questions) : une migration publiée ne dépend pas de constantes qui évolueront.
- **Noms → dictionnaire par alignement complet** (`syncWorldDictionary`) plutôt que par suivi d'événements : simple à raisonner (l'ensemble désiré est recalculé), idempotent, et corrige seul un état divergent.
- **Corbeille des fiches** (comme le Cartable) plutôt que suppression directe ; suppression définitive avec confirmation et sauvegarde préalable ; une catégorie de l'auteur ne se supprime que vide (aucune suppression en cascade de fiches).
- **Images dans `assets/`, une par fiche**, reconnues à leur signature (jamais à l'extension), SVG exclu. Limite connue : hors des sauvegardes de base (voir PROGRESS).
- **Hors périmètre assumé** : graphe des relations, import/export des fiches, images multiples, création de fiche depuis `@`, lien d'une sélection — listés dans PROGRESS pour arbitrage.

## ADR-014 – Recherche : documents copiés dans le projet, PDF.js, aucun accès réseau (phase 7)

- **Aucun accès réseau, même pour les adresses web.** Récupérer le titre ou archiver une page demanderait une requête réseau (CSP `connect-src 'self'`, principe « 100 % local, aucune télémétrie »), un moteur de rendu des pages et poserait des questions de sécurité (contenu distant, suivi). Une adresse est donc une donnée saisie (titre, adresse, extrait) ; l'archivage hors ligne se fait en **important une page enregistrée par le navigateur** comme fichier. À reconsidérer seulement sur demande explicite de l'auteur.
- **Fichiers toujours copiés dans le projet** (le projet reste autonome et déplaçable) ; l'option « lien externe » du cahier des charges n'est pas retenue : un lien vers un chemin absolu casse à la copie du projet et obligerait l'interface à fournir des chemins au processus principal. Le contenu transite par IPC (glisser-déposer) ou est lu par le processus principal (dialogue natif) — l'interface ne désigne jamais un chemin.
- **Type reconnu au contenu**, pas à l'extension ; SVG exclu des images (peut contenir des scripts) ; texte accepté seulement si UTF-8 valide sans octet nul. Un faux type tombe dans « fichier » (pièce jointe sans aperçu), jamais dans une visionneuse.
- **PDF.js (`pdfjs-dist`, Apache-2.0)** plutôt que le lecteur PDF intégré à Chromium : ce dernier n'est pas pilotable ni testable dans une fenêtre Electron sandboxée sous CSP stricte ; PDF.js donne le contrôle (page, zoom, texte sélectionnable, intégration au panneau étroit) et se teste de bout en bout. Coût : ~2 Mo de bundle, **chargés à la demande** (`React.lazy`) pour ne rien coûter à qui n'ouvre pas de PDF. Scripts de PDF désactivés ; ressources externes (`cMaps`, polices standard, WebAssembly) non chargées. **La feuille de style complète de PDF.js n'est pas importée** : elle redéfinit des variables CSS globales (`--sidebar-width`…) et déforme l'application (constaté) ; seules les règles du calque de texte sont reprises.
- **DOCX sans dépendance** (lecteur ZIP de ~70 lignes + extraction du texte des paragraphes) plutôt que `mammoth` : l'aperçu ne demande que le texte ; moins de code tiers à auditer ; taille décompressée bornée (archives piégées). Limites assumées : pas d'images, de tableaux ni de mise en forme. L'import/export DOCX complet relève des phases 11 et 12.
- **Markdown rendu en éléments React** (analyseur maison produisant un arbre de données), jamais en HTML : aucune injection possible ; liens limités à `http(s)`. Un test a trouvé et fait corriger une boucle sans fin sur les citations trop imbriquées : l'analyse doit consommer au moins une ligne par tour.
- **Étiquettes du projet partagées** avec le Cartable (table `tag`, association `research_item_tag`) plutôt qu'un second jeu : un seul vocabulaire pour retrouver une idée, un seul gestionnaire. **Dossiers sur un niveau**, propres à la Recherche : suffisant pour classer, aucune gestion de cycles ni de profondeur ; les étiquettes font le reste.
- **Liaison par table de liens** (`research_link`, un seul de `node_id` / `entity_id`) plutôt que des colonnes sur le document : un document peut illustrer plusieurs scènes et fiches ; suppression en cascade côté élément (jamais de lien orphelin). La liaison vise aussi les chapitres (utile : un chapitre = une époque, un lieu).
- **Fichier d'un document supprimé : mis de côté 30 jours.** Les sauvegardes sont des copies de la base **sans** les fichiers : détruire le fichier à la suppression rendrait irrécupérable un document restauré depuis une sauvegarde. Le fichier est déplacé (jamais effacé sur-le-champ), détruit au bout de 30 jours à l'ouverture du projet, et remis en place automatiquement s'il est réclamé. L'archive complète (phase 11) rendra ce mécanisme moins critique.
- **Panneau de référence = état d'interface** (rien d'enregistré dans le projet), en lecture seule, et **toujours rendu dans le même conteneur** que l'éditeur pour ne pas le remonter (curseur et historique d'annulation conservés). Largeur fixe (≈ 42 %) : le redimensionnement viendra avec la finition (phase 12).
- **Liste légère + texte à la demande** (comme le Cartable et le Monde) : la liste ne contient que 300 caractères de texte ; la recherche dans la liste est donc limitée à ce début jusqu'à l'index plein texte de la phase 8.
- **Correctif de sécurité transversal** (découvert en travaillant sur le dépôt de fichiers) : un fichier lâché sur la fenêtre pouvait la faire naviguer vers ce fichier (`will-navigate` autorisait tout `file://`). La navigation est désormais limitée à la page de l'application et les `drop` hors zones d'import sont neutralisés.

## ADR-015 – Recherche avancée : balayage du JSON plutôt qu'index FTS5, délai de garde, remplacement annulable (phase 8)

- **Pas d'index pour la recherche avancée : on balaie le texte.** Le cahier des charges évoque FTS5, et `node_fts` existe depuis la phase 2. Mais les règles demandées (expressions régulières, mot entier, accents, casse, position exacte d'une occurrence dans un paragraphe pour y placer le curseur, remplacement) ne s'expriment pas en FTS5 : il n'aurait servi que de préfiltre, tout en obligeant à maintenir des index (fiches en JSON à aplatir, documents, texte des fichiers) qui pouvaient diverger du texte réellement cherché. **Mesuré** : ≈ 100 ms pour 300 scènes / 360 000 mots (pire cas : aucun résultat), ≈ 20 ms si les résultats sont tronqués — « instantané » avec la minuterie de 0,25 s. **Coût assumé** : proportionnel à la taille du texte (≈ 1 s attendu vers 3,5 millions de mots). Alternative documentée si un jour nécessaire : préfiltrer par FTS5 (index « trigram ») pour les recherches littérales. `node_fts` reste (recherche rapide par préfixe, contrôle de synchronisation dans les tests).
- **Recherche paragraphe par paragraphe, sur le JSON.** C'est ce qui donne (numéro de paragraphe, position) — la même numérotation que l'éditeur —, ce qui permet d'ouvrir une scène avec l'occurrence sélectionnée et d'appliquer un remplacement **en conservant les marques**. Alternative écartée : chercher dans `content_text` (texte aplati) : les positions n'y sont pas rattachables à celles de l'éditeur (le saut de ligne d'un bloc et celui d'un `hardBreak` s'y confondent). Contrepartie : pas de correspondance à cheval sur deux paragraphes.
- **Accents ignorés par dépouillement des deux côtés** (texte et motif) avec table de correspondance des positions, plutôt que par classes de caractères générées. Simple, exact pour le texte littéral ; limite connue en mode regex (le motif perd ses accents).
- **Délai de garde par `vm` + `timeout`** plutôt qu'un `worker_thread` : un worker obligerait à copier tout le texte du projet à chaque requête et à gérer son cycle de vie (déjà fait pour Grammalecte) ; `vm.runInNewContext(..., { timeout })` interrompt V8 dans l'expression régulière même quand le code appelé est celui de l'hôte (vérifié, y compris dans Electron en e2e). Ni sandbox de sécurité (le code exécuté est le nôtre, pas celui de l'auteur) ni limite de mémoire : seulement un chien de garde contre le gel.
- **Remplacement : l'auteur ne remplace que ce qu'il a vu.** Le processus principal ne fait pas confiance à l'aperçu pour les positions (il recalcule tout) mais **exige** que chaque élément figure dans l'aperçu (`revisions`) et soit **inchangé** depuis (`updated_at`) ; ainsi un texte écrit entre l'aperçu et la confirmation n'est jamais touché, et un aperçu tronqué ne remplace pas au-delà de ce qui est listé. Les occurrences et éléments décochés sont transmis par clé stable (`champ:détail:paragraphe:début`).
- **Annulation par état d'avant, pas par instantanés ni par diff.** Les instantanés de scène (`snapshot`) ont une colonne `reason` à `CHECK` fermé (reconstruire la table pour y ajouter un motif aurait été plus risqué qu'une table dédiée) et ne couvrent pas titres, synopsis, notes. `replace_change` garde l'état d'avant des seuls champs modifiés, plus la date « après » : l'annulation refuse un élément modifié depuis. Plutôt perdre une annulation partielle (signalée) qu'un texte écrit ensuite. 10 remplacements conservés. En plus : sauvegarde `auto` **avant** (comme toute opération destructrice), qui reste le filet de sécurité si l'historique a été purgé (10 remplacements conservés).
- **Remplacer seulement dans le plan et le texte** (pas le Monde ni les documents) : les fiches sont des JSON (champs, questionnaire, chronologie) dont le renommage a des effets en cascade (détection des occurrences, dictionnaire du correcteur), et les documents sont des sources externes. Résultats affichés mais en lecture seule ; à reconsidérer sur demande.
- **Texte des fichiers dans une table dérivée** (`research_text`) plutôt que cherché dans les fichiers à chaque requête : la lecture d'un DOCX (décompression) à chaque frappe serait trop lente ; recalculable, reconstruite seule pour les projets d'avant. PDF non indexé (demanderait PDF.js dans le processus principal).
- **Panneau non modal** : la recherche sert à _naviguer_ (clic, `F3`) pendant qu'on lit et corrige dans l'éditeur ; une fenêtre modale l'aurait interdit. Les filtres du plan écartent Monde et documents plutôt que d'être ignorés (« statut = Premier jet » ne doit pas lister des fiches).

## ADR-016 – Mode sans distraction : même éditeur, décorations, plein écran de la fenêtre (phase 9)

- **L'éditeur n'est pas remonté.** Entrer dans le mode masque l'interface par CSS (`data-focus` sur l'espace de travail) au lieu d'afficher un second écran avec un second éditeur : remonter l'éditeur aurait relu la scène en base pendant que l'enregistrement de l'ancien est encore en cours (texte périmé possible), perdu le curseur et l'historique d'annulation. Les composants masqués restent montés (arborescence, inspecteur : état conservé) ; seuls la barre d'outils de l'éditeur, les compteurs, le volet de recherche et le panneau de référence ne sont pas rendus dans le mode.
- **Focus par décorations ProseMirror**, jamais par modification du document : une classe sur le bloc courant (`focus-active`) et, en mode « phrase », sur les portions voisines (`focus-dim`) ; le reste est estompé par la feuille de style (un seul nœud décoré à trouver à chaque transaction, quelle que soit la taille de la scène). Le découpage en phrases (`lib/sentences.ts`) est une heuristique française pure, testée ; erreur possible = effet visuel faux, jamais de perte de texte.
- **Machine à écrire par `handleScrollToSelection`** : ProseMirror appelle ce crochet quand une frappe ou une touche de navigation demande de rendre le curseur visible (jamais pour un clic) ; on le remplace par un centrage à ≈ 45 % de la hauteur. Pas de gestionnaire d'événements ni de minuterie à nous. Les marges haute et basse (≈ 45 % / 55 %) permettent de centrer toute ligne.
- **Les réglages de texte (police, taille, largeur, interligne) sont ceux de l'éditeur**, pas une seconde copie : un seul endroit à comprendre, et la prose garde partout le même aspect. Les réglages propres au mode (machine à écrire, focus, fond, sons, compteur, plein écran) ont leur propre magasin local, validé à la lecture comme `editor-settings`.
- **Plein écran de la fenêtre** (`BrowserWindow.setFullScreen`) par un canal IPC validé (booléen strict) et un événement de retour : l'interface suit l'état **réel** (le système peut quitter le plein écran sans elle). Le mode ne dépend pas du plein écran : s'il est refusé ou désactivé, tout fonctionne dans la fenêtre.
- **Réapparition de la barre** : au mouvement de la souris, en ignorant les mouvements nuls (le navigateur en émet quand le défilement de la machine à écrire déplace le contenu sous une souris immobile — sans ce filtre la barre clignoterait en écrivant) ; visible aussi au survol et au focus clavier (accessibilité : elle n'est jamais retirée de l'ordre de tabulation).
- **`Échap` ne se fie pas à `defaultPrevented`** : ProseMirror empêche toujours l'action par défaut d'Échap dans l'éditeur (constaté par le test e2e) ; on regarde ce qui est ouvert (fenêtre, menu, suggestions `@`, palette). Le panneau de réglages intercepte son `Échap` en phase de capture.
- **Sons synthétisés** (Web Audio : bruit filtré, deux notes) plutôt que des fichiers : aucun actif à embarquer ni à licencier, hors ligne, volume borné bas, cadence limitée, désactivés par défaut. Contexte audio créé au premier son seulement.
- **Un seul message jamais masqué** : l'échec d'enregistrement. Masquer la barre d'état ne doit pas masquer qu'un texte n'est plus sauvegardé.

## Licences des dépendances principales

Electron, React, Vite, Zustand, i18next, TipTap, ProseMirror, Vitest, Playwright, electron-builder : MIT / Apache-2. `pdfjs-dist` (PDF.js, phase 7) : Apache-2.0. `lucide-react` : ISC. Polices Inter et Literata : SIL OFL 1.1. Aucune dépendance copyleft à ce stade. Grammalecte 2.3.0 (GPL v3, `graphspell/dawg.js` en MPL 2) est vendorisé dans `vendor/grammalecte/` depuis la phase 5 (voir ADR-003 et ADR-012) ; la licence du dictionnaire reste à vérifier avant distribution.
