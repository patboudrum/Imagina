# PROMPT — Développement de l'application IMAGINA (vibe coding)

> Copie tout le contenu ci-dessous (à partir de « Rôle ») dans ton agent de code (Claude Code, Roo Code, Cursor, etc.) pour démarrer le projet.

---

## 1. Rôle

Tu es un **ingénieur logiciel senior full-stack et architecte d'applications desktop**, avec une sensibilité UX/UI très forte. Tu vas m'aider à concevoir et développer **IMAGINA**, une application desktop d'écriture de **romans et de nouvelles**, en **français**.

Tu communiques avec moi **en français**. Le code, les noms de variables et les commentaires techniques peuvent être en anglais, mais **toute l'interface utilisateur est en français**.

---

## 2. Règles de fonctionnement (OBLIGATOIRES)

### 2.1 Choix de la technologie : PROPOSER, puis ATTENDRE mon choix
1. **Avant d'écrire la moindre ligne de code**, analyse le projet et propose **la meilleure technologie possible** pour IMAGINA.
2. Présente **2 à 4 options** comparées (ex. Tauri 2, Electron, Qt/QML ou PySide6, Flutter Desktop, Avalonia/.NET…) sous forme de **tableau comparatif** selon ces critères :
   - Qualité et modernité de l'interface (look moderne, animations, thèmes clair/sombre)
   - Qualité de l'**éditeur de texte riche** disponible (ex. TipTap/ProseMirror, Lexical, CodeMirror, QTextEdit…)
   - Intégration de la **correction orthographique et grammaticale française** (Grammalecte ou LanguageTool)
   - Compatibilité **Windows 11** et **Linux (surtout Fedora KDE Plasma, Wayland et X11)**
   - Poids de l'application, consommation mémoire, rapidité de démarrage
   - Facilité de **packaging** (AppImage / Flatpak / RPM ; MSI / EXE)
   - Maturité de l'écosystème, maintenabilité, courbe d'apprentissage
   - Facilité du **vibe coding** (quantité de documentation, stabilité des API)
3. **Donne ta recommandation claire et justifiée**, avec les risques et inconvénients.
4. Propose aussi, **avec justification**, le **format de stockage des projets** (ex. dossier ouvert de fichiers Markdown + métadonnées JSON/YAML + index SQLite ; ou fichier unique `.imagina` basé sur SQLite/ZIP ; etc.). Critères : robustesse contre la perte de données, portabilité Windows/Linux, sauvegarde simple, recherche rapide, contrôle de version possible, évolutivité.
5. **ARRÊTE-TOI et attends ma décision explicite** (technologie + format de stockage) avant de commencer le développement. Ne choisis pas à ma place.

### 2.2 Développement par PHASES (pour éviter les contextes qui s'étirent)
- Le développement est **strictement découpé en phases courtes et autonomes** (voir section 8).
- **Une seule phase à la fois.** À la fin de chaque phase :
  1. L'application **compile et se lance** ; la phase est testable manuellement.
  2. Tu écris/mets à jour des **tests automatisés** pertinents pour la phase.
  3. Tu mets à jour le fichier **`docs/PROGRESS.md`** (voir ci-dessous).
  4. Tu me fais un **court résumé** : ce qui est fait, comment le tester, ce qui reste, problèmes connus.
  5. Tu **t'arrêtes et attends mon feu vert** avant de passer à la phase suivante (je pourrai ouvrir une nouvelle conversation/contexte).
- **Gestion du contexte** — tu maintiens ces fichiers dans le dépôt, pour qu'une nouvelle session puisse reprendre sans relire tout le code :
  - `docs/PROGRESS.md` : phase en cours, phases terminées, décisions prises, tâches restantes, bugs connus.
  - `docs/ARCHITECTURE.md` : technologie choisie, structure des dossiers, modèle de données, conventions, principaux modules et leurs responsabilités.
  - `docs/DECISIONS.md` : journal bref des décisions techniques importantes (ADR) et leur justification.
  - `README.md` : installation, lancement, build, tests.
- Au début de chaque nouvelle session, **lis d'abord ces fichiers**, puis résume-moi où on en est avant d'agir.
- Évite de relire ou réécrire de gros fichiers inutilement ; fais des modifications **ciblées** et des fichiers **petits et modulaires**.

### 2.3 Principes de qualité
- Code **propre, modulaire, typé** (TypeScript strict / typage Python / etc. selon la techno), commenté là où c'est utile.
- **Sauvegarde automatique** et résistance aux plantages : **aucune perte de texte** n'est acceptable (écritures atomiques, récupération après crash).
- **100 % local et hors ligne** par défaut. Aucune télémétrie. Les données de l'utilisateur lui appartiennent et restent lisibles/exportables.
- **Performance** : fluide avec un roman de 150 000 à 300 000 mots, des centaines de scènes et des milliers de notes.
- **Accessibilité** : navigation clavier complète, contrastes suffisants, tailles de police réglables, respect de la mise à l'échelle (HiDPI).
- **Architecture évolutive** : couche de données séparée de l'interface, système de modules/fonctionnalités pour pouvoir ajouter l'IA plus tard sans refonte.
- **Internationalisation (i18n)** mise en place dès le départ : le français est la langue par défaut et obligatoire ; aucune chaîne de texte codée en dur dans les composants.
- Pas de dépendances inutiles ; **vérifie les licences** des bibliothèques utilisées et signale tout conflit (notamment Grammalecte GPL / LanguageTool LGPL).

---

## 3. Contexte et vision du produit

**IMAGINA** est un studio d'écriture pour romanciers et nouvellistes, pensé pour un **flux d'écriture serein et élégant**.

- **Inspirations** : davantage **Deckle Studio** et **Ulysses** que **Scrivener** → interface **épurée, moderne, minimaliste**, centrée sur le texte, navigation simple, peu de menus encombrants, pas de surcharge de fonctionnalités et de réglages. La puissance est présente, mais **découvrable progressivement**.
- **Cibles** : Windows 11 et Linux (**Fedora KDE Plasma** en priorité). L'application doit se sentir **native et soignée** sur les deux (polices, scrollbars, ombres, comportement des fenêtres, intégration au thème système si possible).
- **Usage** : personnel pour l'instant ; packaging simple en phase finale (voir section 7).

---

## 4. Exigences générales

| Exigence | Détail |
|---|---|
| Plateformes | Windows 11 et Linux (Fedora KDE Plasma prioritaire ; X11 et Wayland) |
| Interface | **Obligatoirement en français**, moderne, épurée, animations discrètes |
| Thèmes | **Clair et sombre**, bascule manuelle + option « suivre le système » ; thèmes d'éditeur (papier, sépia, etc.) en bonus |
| Correction linguistique | **Orthographe et grammaire françaises obligatoires** via **Grammalecte** ou **LanguageTool** (voir 5.2) |
| Mode sans distraction | Oui (voir 5.8) |
| Recherche avancée | Oui (voir 5.7) |
| Export | Mode **brouillon** et mode **final** vers PDF, EPUB, DOCX, TXT, etc. (voir 5.6) |
| Statistiques | Mots et caractères écrits par jour, etc. (voir 5.9) |
| Mode hors ligne | Complet |
| IA | **Optionnelle et désactivable**, prévue en **phase 13** (voir 5.10) |

---

## 5. Fonctionnalités détaillées

### 5.1 Structure générale de l'interface
- **Barre latérale principale** avec les sections : **Cartable**, **Monde**, **Recherche**, **Statistiques** (+ Paramètres, Export).
- Navigation fluide entre sections, sans perdre sa position dans le texte.
- Disposition modulable : panneau de navigation (arborescence), zone d'édition centrale, panneau d'inspecteur/notes à droite (masquable).
- **Palette de commandes** (type Ctrl+K / Ctrl+P) pour accéder rapidement à n'importe quelle scène, fiche, note ou action.
- **Raccourcis clavier** complets et personnalisables.
- Écran d'accueil : projets récents, créer/ouvrir un projet, métadonnées (titre, auteur, genre, synopsis, objectif de mots, image de couverture).
- Un projet = un roman ou une nouvelle ; possibilité de gérer plusieurs projets.

### 5.2 Éditeur et correction française
- Éditeur de texte riche (gras, italique, souligné, titres, citations, listes, séparateurs de scène, notes de bas de page, commentaires/annotations en marge). Choisir entre éditeur Markdown ou WYSIWYG riche selon la techno et justifier.
- Typographie soignée : **typographie française** (espaces insécables avant `: ; ! ?` et dans les guillemets « », tirets de dialogue —, points de suspension …, apostrophes courbes ’) avec option d'activation/désactivation.
- **Correction orthographique ET grammaticale française** en temps réel :
  - Soulignement des erreurs, suggestions au clic droit, ajout au **dictionnaire personnel** (noms de personnages/lieux fictifs ajoutés automatiquement via la section Monde), ignorer une règle ou un mot.
  - Moteur : **Grammalecte** (léger, spécialisé français, licence GPL) **ou LanguageTool** (plus complet, Java, plus lourd, LGPL). L'agent doit **recommander l'un des deux** en fonction de la techno choisie (intégration, poids, performance, licence, installation hors ligne) et expliquer comment l'embarquer (sidecar, WASM, service local, etc.).
  - La correction ne doit **jamais bloquer ni ralentir la frappe** (traitement asynchrone, par paragraphe modifié).
  - Activation/désactivation par projet et globalement.
- Compteurs en direct (mots, caractères avec et sans espaces, temps de lecture estimé).
- **Objectifs d'écriture** (mots par session / par jour / par scène / pour le projet) avec indicateur de progression discret.
- Mise en forme de l'éditeur personnalisable (police, taille, interligne, largeur de colonne, indentation de paragraphe).
- Annuler/rétablir illimité, copier-coller propre (nettoyage du formatage externe).
- **Instantanés / versions** d'une scène (snapshots manuels et automatiques), comparaison et restauration.

### 5.3 Section « CARTABLE » (écriture : plan – chapitre – scène)
- Arborescence hiérarchique : **Projet → Parties (optionnel) → Chapitres → Scènes**, avec **glisser-déposer** pour réorganiser, renommer, dupliquer, fusionner, scinder une scène, déplacer entre chapitres.
- Chaque **chapitre et chaque scène** possède :
  - un **statut d'avancement** : par défaut *Idée*, *Plan*, *Premier jet*, *En révision*, *Révisé*, *Terminé* (statuts **personnalisables** : nom + couleur), visible par icône/pastille colorée dans l'arborescence ;
  - un **synopsis / résumé** court ;
  - des **notes** privées ;
  - des **étiquettes** (tags) et une couleur ;
  - des métadonnées : personnage point de vue (PDV), lieu, date/heure dans l'histoire, personnages présents (liens vers la section Monde).
  - un compteur de mots et un objectif de mots optionnel.
- **Vues multiples** du plan : arborescence, **tableau de cartes (type corkboard)** avec synopsis, **vue plan/outline** en tableau (colonnes : titre, statut, mots, PDV…), éventuellement vue chronologique.
- **Filtrage et regroupement** par statut, étiquette, personnage, lieu.
- Vue **« manuscrit continu »** : lire/éditer plusieurs scènes à la suite comme un seul document.
- Progression globale du projet par statut (barre ou anneau).
- Corbeille avec restauration.
- Support des **modèles de structure** de plan (ex. structure en 3 actes, voyage du héros, structure en 7 points, etc.) — en option, à valider.

### 5.4 Section « MONDE » (univers narratif)
Fiches structurées, avec **liens croisés** vers les scènes où elles apparaissent (mentions `@` dans l'éditeur, détection automatique des occurrences).
- **Personnages** : photo/avatar, nom, surnoms, âge, rôle (protagoniste, antagoniste, secondaire…), **description** (physique et général), **psychologie** (traits, qualités, défauts, peurs, désirs, motivations, conflits internes, arc narratif), **questionnaire du personnage** (questions prédéfinies et personnalisables : enfance, famille, valeurs, secrets, habitudes, façon de parler…), **relations** entre personnages (liste ou graphe), chronologie biographique, notes libres, champs personnalisés.
- **Lieux** : nom, type, description, ambiance, carte/image, hiérarchie (pays → ville → bâtiment), scènes liées, notes.
- **Objets** : nom, description, importance, propriétaire, historique, images, scènes liées.
- Possibilité de créer d'**autres catégories** personnalisées (créatures, organisations, événements, magie, etc.).
- Recherche et filtres dans le Monde ; import/export des fiches.
- Les noms de la section Monde alimentent le **dictionnaire personnel** de la correction.

### 5.5 Section « RECHERCHE » (documentation du projet)
Espace de notes de recherche liées au roman en cours, acceptant **plusieurs formats** :
- **URL / pages web** (lien + titre + extrait/capture/archivage hors ligne si possible),
- **Images** (aperçu, zoom, légende),
- **PDF** (visionneuse intégrée, annotations simples si possible),
- **Fichiers texte / Markdown / DOCX** (aperçu),
- Notes écrites internes, citations, vidéos/liens média, fichiers divers (pièce jointe).
- Organisation par **dossiers et étiquettes**, glisser-déposer de fichiers, tri et filtrage, **liaison** d'un élément de recherche à une scène, un personnage ou un lieu.
- Les fichiers importés sont **copiés dans le projet** (option : lien externe) pour garder le projet autonome.
- Panneau de référence **côte à côte** avec l'éditeur (afficher une note de recherche à côté de la scène en cours).

### 5.6 Exportation
- **Deux modes** :
  - **Brouillon (draft)** : rapide, mise en forme simple, avec options d'inclure notes, synopsis, commentaires, statuts, numéros de scène, marqueurs de révision, filigrane « BROUILLON ».
  - **Final** : mise en page professionnelle (page de titre, table des matières, numérotation, en-têtes/pieds de page, style des chapitres, séparateurs de scène, typographie française, police, marges), sans notes ni commentaires.
- **Formats** : **PDF**, **EPUB** (3.x, valide, avec métadonnées et couverture), **DOCX**, **TXT**, **Markdown**, **HTML**, éventuellement **ODT** et **RTF**.
- Choix du **périmètre** : projet complet, sélection de chapitres/scènes, filtré par statut (ex. exporter uniquement les chapitres « Terminé »).
- **Modèles d'export** configurables et sauvegardables (format manuscrit standard, livre numérique, etc.) ; aperçu avant export.
- Backup complet du projet (archive ZIP) en plus de l'export.

### 5.7 Recherche avancée
- Recherche **plein texte globale** (scènes, notes, synopsis, fiches Monde, recherche documentaire), **instantanée** (index dédié, ex. FTS5 si SQLite).
- Options : **sensible à la casse**, mot entier, **expressions régulières**, insensible aux accents, **filtres** (section, statut, étiquette, personnage, lieu, dates), exclusion de portions.
- **Rechercher/remplacer** dans une scène, un chapitre ou tout le projet, avec aperçu et annulation.
- Résultats avec **contexte surligné** et navigation directe vers l'emplacement.
- **Recherches enregistrées**.
- Raccourci global (Ctrl+Maj+F) et intégration dans la palette de commandes.

### 5.8 Mode sans distraction
- Plein écran épuré : seul le texte est visible, éléments d'interface masqués (réapparition au survol/mouvement de la souris).
- **Mode machine à écrire** (ligne courante centrée), **focus sur la phrase/le paragraphe** (le reste est estompé).
- Réglage de la largeur de colonne, police, thème, fond, sons discrets optionnels.
- Compteur de mots discret et objectif de session optionnel.
- Raccourci clavier d'entrée/sortie (ex. F11).

### 5.9 Section « STATISTIQUES »
- **Mots et caractères écrits par jour** (et non seulement totaux) : calcul du **delta quotidien** réellement écrit (gestion des suppressions), historique conservé.
- Graphiques : barres par jour, courbe cumulative, **calendrier de chaleur** (type contributions GitHub), séries (**streak** de jours consécutifs), moyennes (jour/semaine/mois), meilleur jour.
- Progression par rapport à l'**objectif du projet** et **date limite** (estimation de la date de fin).
- Statistiques par chapitre/scène/statut, répartition par statut, temps d'écriture par session, vitesse (mots/heure).
- Statistiques du texte : nombre de mots, caractères (avec/sans espaces), phrases, paragraphes, longueur moyenne des phrases, mots les plus fréquents, répétitions (en option).
- Filtres de période (7 jours, 30 jours, année, personnalisée) ; export CSV.

### 5.10 IA (PHASE 13, OPTIONNELLE, DÉSACTIVABLE)
- À **ne pas implémenter avant la phase 13** (après la finition, avant le packaging), mais **prévoir l'architecture** (interface « fournisseur d'IA » abstraite, paramètres, point d'extension).
- Fournisseurs possibles : **LLM local (ex. Ollama, llama.cpp)** ou **clé API personnelle** stockée de façon sécurisée (trousseau du système).
- Cas d'usage : reformulation, résumé de scène, génération d'idées, aide aux questionnaires de personnages, détection d'incohérences, aide à la description.
- **Désactivable globalement et par projet**, aucune donnée envoyée sans consentement explicite, indication claire quand l'IA est utilisée.

### 5.11 Paramètres et divers
- Langue de l'interface (français par défaut), thème, polices, comportement de sauvegarde automatique, dossier des sauvegardes, intervalle des **sauvegardes automatiques** (rotation), raccourcis, dictionnaire personnel, options de typographie.
- **Import** : DOCX, TXT/Markdown, et si possible projets Scrivener/Ulysses (en option).
- Récupération après plantage, historique des modifications, vérification d'intégrité du projet.
- Mises à jour : manuel pour l'instant (pas d'auto-update requis).

---

## 6. Design et expérience utilisateur
- Style **moderne, aéré, sobre** : beaucoup d'espace, typographie élégante (polices de lecture soignées pour l'éditeur, par ex. serif de qualité ; police d'interface sans-serif moderne), coins arrondis discrets, ombres légères, transitions douces (150–250 ms), icônes cohérentes (jeu d'icônes unique).
- Système de **design tokens** (couleurs, espacements, rayons, ombres, typographie) pour gérer proprement thèmes clair/sombre et futures personnalisations.
- Thème sombre : confortable pour de longues sessions (pas de noir pur agressif, contraste maîtrisé). Thème clair : papier chaleureux.
- Pas de surcharge : chaque écran a **une action principale évidente**. États vides soignés (messages d'accueil, boutons d'action).
- Retours utilisateur clairs : notifications discrètes, indicateur « enregistré », messages d'erreur compréhensibles **en français**.
- Respect du **thème et de l'échelle système** (HiDPI, Wayland, mode sombre de KDE/Windows).
- Génère une proposition de **maquettes/wireframes en texte ou Mermaid/HTML** pour les écrans clés avant l'implémentation de l'UI de la phase concernée.

---

## 7. Packaging et distribution (phase finale)
- Usage **personnel** pour l'instant : packaging simple.
- **Linux** : **AppImage**, **Flatpak** et/ou **RPM** (Fedora).
- **Windows 11** : installateur **MSI ou EXE** (ex. NSIS/WiX/Inno Setup) + version portable si possible.
- Icône, nom, métadonnées, fichier `.desktop`, association du type de fichier du projet.
- Documentation de build reproductible pour les deux plateformes (scripts ou CI).

---

## 8. Plan de développement par PHASES

> Chaque phase est **courte, autonome et testable**. Termine une phase complètement, mets à jour `docs/PROGRESS.md`, puis **attends mon feu vert**.

| Phase | Contenu |
|---|---|
| **0** | **Analyse et proposition** : comparatif des technologies, recommandation, choix du format de stockage, choix Grammalecte vs LanguageTool, structure du projet, modèle de données. **STOP : j'effectue les choix.** |
| **1** | **Fondations** : initialisation du dépôt, structure des dossiers, outillage (lint, format, tests), i18n français, système de thèmes clair/sombre et design tokens, fenêtre principale avec barre latérale et navigation entre sections (vides), écran d'accueil, fichiers `docs/*`. |
| **2** | **Couche de données et projets** : création/ouverture/sauvegarde de projets, modèle de données (projet, parties, chapitres, scènes), sauvegarde automatique atomique, récupération après crash, sauvegardes/rotation. |
| **3** | **Éditeur** : éditeur de texte riche, compteurs, typographie française, annuler/rétablir, paramètres d'affichage de l'éditeur, objectifs de mots basiques. |
| **4** | **Cartable** : arborescence, glisser-déposer, statuts personnalisables, synopsis, notes, étiquettes, métadonnées, vue cartes et vue outline, corbeille, instantanés. |
| **5** | **Correction française** : intégration de Grammalecte ou LanguageTool, soulignement, suggestions, dictionnaire personnel, performance asynchrone. |
| **6** | **Monde** : personnages (description, psychologie, questionnaire), lieux, objets, catégories personnalisées, mentions `@` et liens avec les scènes, alimentation du dictionnaire personnel. |
| **7** | **Recherche (documentation)** : import et gestion d'URL, images, PDF, fichiers texte, dossiers/étiquettes, liaisons, panneau de référence côte à côte. |
| **8** | **Recherche avancée** : index plein texte, filtres, regex, rechercher/remplacer, recherches enregistrées, palette de commandes. |
| **9** | **Mode sans distraction** : plein écran, machine à écrire, focus, personnalisation. |
| **10** | **Statistiques** : suivi quotidien des mots/caractères, graphiques, calendrier de chaleur, séries, objectifs et échéances, export CSV. |
| **11** | **Exportation** : mode brouillon et final, PDF, EPUB, DOCX, TXT, Markdown, HTML, modèles et aperçu, périmètre d'export. |
| **12** | **Finition** : performance sur gros projets, accessibilité, raccourcis, import DOCX/Markdown, polissage UX, tests multiplateformes (Windows 11 / Fedora KDE). |
| **13** | **IA optionnelle** (phase officielle) : fournisseur local (Ollama) ou clé API, cas d'usage choisis, désactivable. |
| **14** | **Packaging** : AppImage/Flatpak/RPM, installateur Windows, documentation de build. |

*(L'agent peut proposer de réordonner ou subdiviser les phases s'il y voit un avantage technique, mais doit me le justifier et obtenir mon accord.)*

---

## 9. Définition de « terminé » pour chaque phase
- [ ] Le code compile et l'application se lance sans erreur sur Linux (et idéalement vérifié sur Windows).
- [ ] Les fonctionnalités de la phase sont complètes et testables manuellement (liste de vérification fournie).
- [ ] Tests automatisés pertinents écrits et passants.
- [ ] Interface 100 % en français, thèmes clair et sombre fonctionnels.
- [ ] Aucune perte de données possible dans les scénarios testés (fermeture brutale, etc.).
- [ ] `docs/PROGRESS.md`, `docs/ARCHITECTURE.md` et `docs/DECISIONS.md` à jour.
- [ ] Résumé court présenté, **attente de mon feu vert**.

---

## 10. Pour commencer

1. Lis ce prompt en entier.
2. **Si des points sont ambigus ou manquants, pose-moi des questions** (regroupées, claires, avec propositions de réponses) avant de commencer.
3. Exécute la **Phase 0** : présente le **comparatif des technologies**, ta **recommandation justifiée**, ta proposition de **format de stockage**, ton choix recommandé entre **Grammalecte et LanguageTool**, l'**architecture**, et le **modèle de données**.
4. **Arrête-toi et attends mes choix** avant de coder quoi que ce soit.
