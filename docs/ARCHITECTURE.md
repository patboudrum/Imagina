# IMAGINA – Architecture

## Technologie (validée)

- **Electron** (processus principal Node, interface Chromium) + **TypeScript strict**.
- Interface : **React 19**, **Vite** (via `electron-vite`), **Zustand** (état), **i18next** (i18n), **lucide-react** (icônes).
- Éditeur (phase 3) : **TipTap 3 / ProseMirror**, contenu stocké en JSON ProseMirror.
- Stockage (phase 2) : **dossier-projet SQLite** (`project.db` en WAL, `assets/`, `backups/`), module intégré **`node:sqlite`** (ADR-007), FTS5.
- Recherche documentaire (phase 7) : **pdfjs-dist 6.5** (PDF, Apache-2.0, chargé à la demande) ; DOCX lu sans dépendance (lecteur ZIP maison) ; Markdown rendu par un analyseur maison.
- Correction (phase 5) : **Grammalecte 2.3.0** (JS, `worker_thread`, contexte `vm` isolé), interface abstraite `GrammarProvider` (ADR-003, ADR-012).
- Tests : Vitest + Testing Library (unitaires), Playwright (e2e Electron).

## Structure des dossiers

```
src/
  main/
    index.ts           Fenêtre, instance unique, fermeture sûre (flush de l'interface → fermeture du projet)
    fullscreen-sync.ts  `watchFullScreen` : n'annonce à l'interface que les vrais changements de plein écran (doublons Windows ignorés)
    ipc.ts             Handlers IPC (validation, dialogues natifs, erreurs → Result)
    world-ipc.ts       Handlers IPC du Monde (relit le dictionnaire du correcteur quand les noms changent)
    research-ipc.ts    Handlers IPC de la Recherche (dialogue d'import, « afficher dans le dossier », ouverture d'une adresse http(s) dans le navigateur)
    search-ipc.ts      Handlers IPC de la recherche avancée (recherche, remplacement, annulation, recherches enregistrées)
    stats-ipc.ts       Handlers IPC des statistiques (aperçu, analyse du texte, date limite, export CSV via boîte de dialogue)
    export-ipc.ts      Handlers IPC de l'export (aperçu, export avec boîte « Enregistrer sous », modèles, couverture, archive du projet, « afficher dans le dossier »)
    (réglages)         `data/app-settings.ts` : `settings.json` du dossier utilisateur (sauvegarde automatique) ; `shared/app-settings.ts` : types, bornes, validation (pure)
    ai-ipc.ts          Handlers IPC de l'IA (réglages, clé, modèles, conversation et aide à l'écriture en flux) ; branche `safeStorage` d'Electron sur le magasin de clé
    import-ipc.ts      Handlers IPC de l'import (choix du fichier, aperçu, application, annulation) et de la restauration d'une archive de projet (deux boîtes natives)
    export-pdf.ts      PDF : fenêtre Chromium cachée (sans script, sans réseau, session isolée) + `printToPDF` ; seule partie de l'export qui dépend d'Electron
    export-pdf-guard.ts  `isSameFile` : seule la page du document est autorisée (comparaison des fichiers réels, noms courts Windows compris)
    export/            Composition des exports SANS dépendance à Electron (testable seule) : model, typography, text, html, docx, epub, zip-writer, image, labels, export-service
    project-manager.ts Projet ouvert (un seul), récents, sauvegarde périodique (sans Electron)
    data/              Couche de données SANS dépendance à Electron (testable seule)
      database.ts        Ouverture SQLite (WAL, synchronous=FULL, foreign_keys), integrity_check
      migrations.ts      Schéma versionné (PRAGMA user_version), migrate(), refus « projet trop récent »
      project-session.ts Session d'un projet : création/ouverture/récupération, transactions, fermeture (délègue aux modules ci-dessous)
      node-store.ts      Lecture des nœuds (liste légère + étiquettes), rangs (renumber), écriture du contenu et du journal
      plan-ops.ts        Structure du plan : créer, déplacer, dupliquer, corbeille, fusion, scission, manuscrit
      labels.ts          Statuts et étiquettes (CRUD, ordre, assignation)
      snapshots.ts       Instantanés de scène
      backups.ts         VACUUM INTO, noms, rétention, restauration
      project-folder.ts  Nom de dossier valide Windows/Linux, chemin libre
      recents.ts         Projets récents (JSON validé à la lecture)
      atomic-file.ts     Écriture atomique (tmp + fsync + rename)
      stats-store.ts     Statistiques : séances d'écriture (`recordSession`), lecture du journal et des séances, textes à analyser (SQL seulement)
      grammar-store.ts   Dictionnaire personnel et règles ignorées d'un projet (SQL)
      world-store.ts     Monde : catégories, fiches, relations, table `mention` (liens fiches ↔ scènes), alignement du dictionnaire
      world-images.ts    Image d'une fiche : reconnaissance par signature, copie atomique dans `assets/world/`, lecture en URL `data:` ; `sniffImage` réutilisé par la Recherche
      research-store.ts  Recherche : dossiers, documents (liste légère, détail), étiquettes, liens, corbeille (SQL seulement)
      research-files.ts  Fichiers des documents : reconnaissance du type au contenu, copie atomique dans `assets/research/`, mise de côté dans `assets/trash/` (30 jours), restauration d'un fichier manquant
      research-preview.ts Aperçus : texte / Markdown (début borné) et DOCX (paragraphes, titres, listes)
      search-store.ts    Recherche avancée : chargement des éléments, filtres, groupes de résultats, plan et écriture d'un remplacement, annulation, recherches enregistrées (SQL)
      search-guard.ts    Délai de garde d'un calcul de recherche (`vm` + `timeout`) : une regex catastrophique est interrompue
      research-text.ts   Texte extrait des fichiers texte / Markdown / Word (table dérivée `research_text`), indexation à l'import et rattrapage
      export-store.ts    Export : lecture du manuscrit (SQL), modèles enregistrés, couverture (`assets/export/`), archive ZIP complète du projet
      import-store.ts    Insertion d'un plan importé (une transaction, à la fin du plan ou d'une partie)
      zip-file.ts        Lecture d'un ZIP sur disque, entrée par entrée, vérifiée (taille annoncée, CRC)
      archive-restore.ts Restauration d'une archive de projet : plan d'extraction sûr, dossier temporaire, base vérifiée, renommage
      zip-reader.ts      Lecture minimale d'un ZIP en mémoire (répertoire central, stocké/deflate, taille décompressée bornée)
    ai/                IA optionnelle SANS dépendance à Electron (testable seule) : provider (interface AiProvider), http (appel sans redirection, lecture ligne à ligne, codes d'erreur), ollama-provider, openrouter-provider, secret-store (clé chiffrée par un SecretCipher injecté), prompts (consignes de « reformuler » et « décrire », message du modèle), ai-service (interrupteurs, consentement, flux annulable)
    import/            Import d'un manuscrit SANS dépendance à Electron : model (blocs intermédiaires, nettoyage, titres repérés, typographie, blocs → document de l'éditeur), text-import / markdown-import / docx-import (un lecteur par format), plan (blocs → parties / chapitres / scènes, aperçu, arbre à insérer), import-service (lecture du fichier, aperçu, application, import en attente)
    grammar/           Correction française SANS dépendance à Electron (testable seule)
      provider.ts        Interface GrammarProvider (check, suggest, setDictionary, setIgnoredRules, setOptions)
      engine.ts          Charge Grammalecte dans un contexte `vm` (même ordre que le worker officiel) ; check, suggest, dictionnaire, règles, catégories
      text-prep.ts       NFC + suppression des traits d'union conditionnels, avec recalage des positions
      protocol.ts        Messages main ↔ worker
      worker.ts          Point d'entrée du worker_thread
      worker-provider.ts Fournisseur : démarrage paresseux, rejeu de l'état, plantage/blocage/redémarrage, époque
      grammar-service.ts Relie le fournisseur au projet ouvert (dictionnaire, règles, réglages)
      vendor-dir.ts      Localise `vendor/grammalecte` (développement) ou `resources/grammalecte` (empaqueté)
  preload/     Pont IPC typé (contextIsolation) → window.imagina
  shared/      Types et logique pure partagés : import.ts (types de l'import, bornes, validation, éléments écartés), ipc.ts, project.ts, errors.ts, validation.ts, prosemirror-text.ts (extraction de texte, compteurs), french-typography.ts (règles de frappe), outline-ops.ts (règles de déplacement/dépôt, utilisées par le main ET l'interface), doc-ops.ts (fusion de documents), text-diff.ts (comparaison de textes), sections.ts, world.ts (types, modèles de fiche, détection des noms, suggestions `@`), world-validation.ts, research.ts (types, limites, adresses, noms de fichier, filtres et tri), research-validation.ts, search.ts (types, limites, clés d'occurrence), search-engine.ts (moteur PUR : correspondance, accents, remplacement dans le JSON ProseMirror), search-validation.ts, sentences.ts (découpage en phrases), stats.ts (types, limites), stats-engine.ts (moteur PUR : périodes, séries, séries de jours, calendrier de chaleur, estimation, séances, plan, CSV), text-stats.ts (analyse du texte), stats-validation.ts
  renderer/
    index.html
    src/
      design-system/  tokens.css (valeurs fixes), themes.css (couleurs clair/sombre), base.css
      i18n/           fr.json + init i18next (français par défaut)
      store/          ui-store.ts (vue, section, thème, inspecteur, palette), project-store.ts (projet ouvert, plan, statuts, étiquettes, objectifs, état d'enregistrement), cartable-store.ts (mode d'affichage, repli, filtres, regroupement, boîtes de dialogue), editor-settings-store.ts (affichage de l'éditeur, objectif de séance, correction globale), editor-store.ts (compteurs en direct), grammar-store.ts (état de la correction du projet, remarques de la scène, occurrences ignorées), world-store.ts (catégories, fiches, relations, sélection, filtres, boîtes de dialogue du Monde), research-store.ts (dossiers, documents, liens, filtres, tri, import, compte rendu), reference-store.ts (panneau de référence : ouvert, document affiché), search-store.ts (requête, résultats, exclusions, remplacement, historique, recherches enregistrées, demande d'affichage dans l'éditeur), stats-store.ts (vue, unité, période, aperçu, analyse du texte, date limite), shortcuts-store.ts (raccourcis personnalisés, enregistrement en cours), settings-store.ts (catégorie, réglages de sauvegarde, copies, intégrité)
      lib/            theme.ts, use-theme.ts, api.ts (window.imagina + unwrap), autosave.ts, flush-registry.ts, outline.ts, format.ts, editor-settings.ts (réglages validés), goals.ts (progression des objectifs), node-filter.ts (filtres et regroupements du plan), normalize.ts, markdown.ts (Markdown → arbre de données)
      components/     composants génériques (ThemeToggle, ProgressBar, ContextMenu, ConfirmDialog)
      features/       home/, workspace/, editor/, cartable/, world/, research/, search/, focus/, stats/, export/, settings/, commands/, project/ (une feature = un dossier)
vendor/
  grammalecte/  Code tiers non modifié (GPL-3.0), SOURCE.md : origine, empreinte, fichiers
tests/
  unit/   Vitest (jsdom)
  e2e/    Playwright (lance l'app construite)
scripts/  run.mjs (retire ELECTRON_RUN_AS_NODE), gen-notices.mjs (génère licenses/npm-notices.txt), gen-icon.mjs (build/icon.png)
build/    icon.svg (source), icon.png (généré) ; electron-builder.yml à la racine (empaquetage, ADR-025) ; .github/workflows/ (ci.yml, package.yml)
docs/     PROGRESS, ARCHITECTURE, DECISIONS, WIREFRAMES
licenses/ MPL-2.0.txt, npm-notices.txt (généré) ; à la racine : LICENSE (GPL-3.0-or-later), THIRD-PARTY-NOTICES.md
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

| Module                         | Responsabilité                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| `main/index.ts`                | Fenêtre, instance unique, thème natif, Wayland (ozone), fermeture sûre                             |
| `main/ipc.ts`                  | Canaux IPC : validation des entrées, dialogues natifs, conversion des erreurs en codes             |
| `main/project-manager.ts`      | Projet ouvert, projets récents, sauvegarde périodique                                              |
| `main/data/project-session.ts` | Toutes les opérations de données d'un projet (transactions)                                        |
| `preload/index.ts`             | Expose `window.imagina` (thème, projets, nœuds, sauvegardes, `onFlushRequest`)                     |
| `store/ui-store.ts`            | État d'interface ; persiste thème et inspecteur (validation à la lecture)                          |
| `store/project-store.ts`       | Projet ouvert, plan, sélection, état d'enregistrement, erreurs, avis                               |
| `lib/autosave.ts`              | Enregistrement automatique (anti-rebond, délai max, réessai, flush)                                |
| `lib/flush-registry.ts`        | Enregistrements en attente à vider avant fermeture (projet ou fenêtre)                             |
| `lib/theme.ts`, `use-theme.ts` | Résolution clair/sombre/système, application et synchro native                                     |
| `features/home`                | Accueil : nouveau projet (dialogue), ouvrir, projets récents                                       |
| `features/workspace`           | Barre latérale, mise en page, barre d'état (objectifs), bannière de récupération                   |
| `features/editor`              | Éditeur de scène TipTap : extensions, barre d'outils, affichage, compteurs, objectifs              |
| `features/cartable`            | Arborescence, corbeille, cartes, tableau du plan, manuscrit, fiche, instantanés                    |
| `features/world`               | Liste, fiche, relations, questionnaire, catégories, inspecteur « Apparitions », présence           |
| `features/editor/mention-*`    | Marque « lien vers une fiche », menu `@`, Ctrl+clic, liens orphelins signalés                      |
| `main/grammar/*`               | Correction : moteur Grammalecte dans un worker, fournisseur, service lié au projet                 |
| `features/editor/grammar-*`    | Plugin de soulignements, menu d'une remarque, panneau et dialogue du dictionnaire                  |
| `features/research`            | Liste, document, visionneuses (image, PDF, texte, Word), dossiers, liens, panneau de référence     |
| `features/search`              | Panneau de recherche : requête, options, filtres, résultats, remplacement, recherches enregistrées |
| `features/commands`            | Palette de commandes (filtre insensible aux accents)                                               |
| `features/export`              | Modèles, format et mode, périmètre, contenu, mise en page, couverture, aperçu, archive             |
| `features/settings`            | Paramètres : apparence, éditeur, sans distraction, correction, sauvegardes, raccourcis, à propos   |
| `features/import`              | Boîte « Importer un manuscrit » : réglages du découpage, aperçu à cases, totaux, avertissements    |
| `lib/shortcuts.ts`             | Raccourcis : combinaisons, validation, défauts, conflits, filtrage du stockage (pur)               |

## Modèle de données (schéma v9)

| Table                    | Contenu                                                                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `project`                | Une seule ligne (`id = 1`) : titre, auteur, genre, type (`novel`/`short_story`), synopsis, objectif de mots, langue                                                                                                                                                                               |
| `status`                 | Statuts d'avancement (nom, couleur, position) ; 6 par défaut, personnalisables (créer, renommer, recolorer, ordonner, supprimer)                                                                                                                                                                  |
| `node`                   | Plan : `kind` (`part`/`chapter`/`scene`), `parent_id`, `position` (rang parmi les frères), titre, synopsis, notes, `status_id`, `content_json` (document ProseMirror), `content_text`, `word_count`, `char_count`, `word_goal` (v2), `pov`, `location`, `story_date` (v3), `trashed_at`           |
| `writing_log`            | Un enregistrement par **jour local** : mots/caractères ajoutés et supprimés (delta réel)                                                                                                                                                                                                          |
| `setting`                | Clé/valeur ; `session.clean` (`true`/`false`) détecte une fermeture brutale                                                                                                                                                                                                                       |
| `tag` / `node_tag` (v3)  | Étiquettes du projet (nom unique sans casse, couleur, ordre) et leur association aux éléments (suppression en cascade)                                                                                                                                                                            |
| `snapshot` (v3)          | Instantanés d'une scène : texte JSON, mots, motif (`manual`, `before-restore`, `before-merge`, `before-split`), date ; supprimés avec leur scène                                                                                                                                                  |
| `dictionary_word` (v4)   | Dictionnaire personnel du projet : `word` (unique, la casse compte), `source` (`user`/`world`), date                                                                                                                                                                                              |
| `ignored_rule` (v4)      | Règles de grammaire ignorées pour le projet (`rule_id`)                                                                                                                                                                                                                                           |
| `entity_category` (v5)   | Catégories de fiches : `kind` (`character`/`place`/`object`/`custom`, choisit le modèle de fiche), nom pluriel/singulier, couleur, ordre, `questions` (JSON : questionnaire modifiable) ; 3 catégories créées par la migration                                                                    |
| `entity` (v5)            | Fiche : catégorie, `parent_id` (lieu englobant, même catégorie), nom, `aliases` (JSON), `summary` (rôle/type/importance), `fields`/`answers` (JSON clé → texte), `custom`, `timeline` (JSON), notes, `image` (fichier de `assets/world/`), `detect` (chercher le nom dans le texte), `trashed_at` |
| `entity_relation` (v5)   | Relation orientée entre deux fiches (libellé libre ; unique par triplet) ; supprimée avec ses fiches                                                                                                                                                                                              |
| `mention` (v5)           | **Dérivée** : (scène, fiche) → `linked` (liens @), `found` (occurrences du nom), `manual` (présence indiquée). Seul `manual` est une saisie ; le reste se recalcule                                                                                                                               |
| `asset` (v6)             | Fichier copié dans le projet : `path` (relatif à `assets/`, `research/<uuid>.<ext>`), nom d'origine, type MIME, taille, SHA-256                                                                                                                                                                   |
| `research_folder` (v6)   | Dossier de recherche (nom unique sans casse, position) ; un seul niveau                                                                                                                                                                                                                           |
| `research_item` (v6)     | Document : `kind` (`note`/`url`/`quote`/`image`/`pdf`/`text`/`docx`/`file`), dossier (`ON DELETE SET NULL`), titre, `body` (texte, extrait, notes), `url`, `source`, `caption`, `asset_id` (fichiers), `trashed_at`                                                                               |
| `research_item_tag` (v6) | Étiquettes d'un document : **les étiquettes du projet** (table `tag`, communes au Cartable) ; supprimées en cascade                                                                                                                                                                               |
| `research_link` (v6)     | Lien document → élément du plan (`node_id`) **ou** fiche (`entity_id`) (un seul des deux, `CHECK`) ; unique par couple ; supprimé en cascade avec le document, l'élément ou la fiche                                                                                                              |
| `writing_session` (v8)   | Séance d'écriture (phase 10) : jour, début, fin, temps actif, mots et signes ajoutés / supprimés                                                                                                                                                                                                  |
| `export_template` (v9)   | Modèle d'export de l'utilisateur : nom (unique, sans casse ASCII), options (JSON relu par `readTemplateOptions` : une valeur abîmée redevient la valeur par défaut), ordre. Les modèles intégrés sont dans `shared/export.ts`                                                                     |
| `saved_search` (v7)      | Recherche enregistrée : nom (unique sans casse), requête (JSON validé à la lecture ; une requête illisible est ignorée), ordre                                                                                                                                                                    |
| `research_text` (v7)     | **Dérivée** : texte extrait des fichiers texte / Markdown / Word (≤ 2 000 000 caractères), supprimé avec son document                                                                                                                                                                             |
| `replace_batch` (v7)     | Remplacement global annulable : recherche, remplacement, nombre d'occurrences, date, `undone_at` ; on garde les 10 derniers                                                                                                                                                                       |
| `replace_change` (v7)    | Par élément du plan modifié : titre / synopsis / notes / contenu **d'avant** (NULL si inchangé) et `after_updated_at` (refuse l'annulation d'un élément modifié depuis)                                                                                                                           |
| `node_fts` (FTS5)        | Index plein texte externe sur `node` (titre, synopsis, notes, texte), `unicode61 remove_diacritics 2`, tenu à jour par déclencheurs                                                                                                                                                               |

Hiérarchie : Projet → Partie (racine) → Chapitre (racine ou partie) → Scène (racine ou chapitre) ; contrôlée par `canBeChildOf`. Mots : séparation par espaces (insécables inclus), un « mot » contient une lettre ou un chiffre (tiret de dialogue seul exclu).

Réglages de correction dans `setting` : `grammar.enabled` (absent = actif), `grammar.options` (JSON : seulement les écarts aux valeurs par défaut des catégories).

Tables **ajoutées plus tard par migrations** (chaque phase crée les siennes) : `session` (10).

## Éditeur (phase 3)

- **Schéma ProseMirror** (`features/editor/extensions.ts`) : paragraphe, titres 1-3, citation, listes, `hardBreak`, `sceneBreak` ; marques gras/italique/souligné. Les types doivent rester alignés avec `shared/prosemirror-text.ts` (extraction de texte pour `content_text`) — un test le vérifie. Les nouveaux types (notes de bas de page, commentaires, mentions) s'ajouteront avec leurs phases **en étendant** le schéma, jamais en le restreignant.
- **Chargement sûr** (`scene-doc.ts`) : le document est validé contre le schéma avant montage ; s'il est inconnu, repli sur le texte brut + avertissement ; si la lecture échoue, aucun éditeur n'est monté.
- **Flux d'enregistrement** : `onUpdate` → sérialisation différée (≤ 1 fois / 150 ms, vidée immédiatement par `flush`) → `Autosaver` (0,8 s / 5 s max) → `nodes.saveContent`. Les compteurs en direct sont calculés avec les mêmes fonctions que le processus principal (`countWords`…), donc identiques à ceux enregistrés.
- **Typographie** : règle pure (`shared/french-typography.ts`) appelée par un plugin ProseMirror (`handleTextInput`, priorité haute pour devancer les règles Markdown). Le réglage est lu à chaque frappe (aucune recréation de l'éditeur). Chaque correction ferme le groupe d'historique avant elle.
- **Objectifs** : `lib/goals.ts` corrige les valeurs enregistrées (scène, jour, projet) de l'écart avec le texte affiché pour une progression en direct ; la séance = total de mots du projet − total à l'ouverture.
- **Pont éditeur** (`editor-bridge.ts`) : donne à la palette l'éditeur actif pour les commandes d'édition.

## Cartable (phase 4)

- **Règles de structure partagées** (`shared/outline-ops.ts`) : `canMove`, `resolveDrop`, `resolveStep` sont des fonctions pures utilisées à la fois par l'interface (indicateur de dépôt, refus immédiat) et par le processus principal (qui revalide toujours : l'interface n'est jamais une garantie).
- **Rangs** : `position` n'a pas à être dense ni unique. Les opérations renumérotent les frères **actifs** (0..n-1) et laissent les rangs des éléments à la corbeille intacts : c'est ce qui permet de les remettre à leur place. Un déplacement indique le **rang final** parmi les enfants actifs du nouveau parent.
- **Corbeille** : `trashed_at` identique pour l'élément et tous ses descendants actifs (un élément supprimé avant son chapitre garde son propre horodatage et n'est pas ressuscité avec lui). Restaurer rend l'élément à son parent d'origine s'il existe et peut l'accueillir, sinon à la racine. Suppression définitive = `DELETE` (cascade : descendants, étiquettes, instantanés) précédée d'une sauvegarde `auto` faite **hors transaction** (`VACUUM INTO` l'interdit dans une transaction).
- **Opérations atomiques** : chaque opération de structure est une transaction et renvoie le **plan complet** (`PlanChange`) ; l'interface remplace son plan d'un bloc (pas de mise à jour partielle qui pourrait diverger). `contentChanged` incrémente `editorRevision`, ce qui remonte l'éditeur ouvert (clé du composant) pour qu'il relise la base.
- **Écriture de texte sans « écrire »** : `writeContent(..., log)` ; fusion, scission et restauration d'un instantané passent `log = false` (déplacer du texte n'est pas en produire : le journal d'écriture et l'objectif du jour ne bougent pas).
- **Enregistrement des champs de fiche** (`MetaField`) : même `Autosaver` que le texte, enregistré au changement d'élément et à la fermeture (registre de vidage). Les valeurs sont conservées **telles que saisies** (pas de `trim` côté processus principal, sinon une espace tapée serait supprimée à l'enregistrement).
- **Modes d'affichage** (`cartable-store`) : Écrire / Cartes / Plan / Manuscrit. Seul le mode est mémorisé ; repli, filtres, regroupement repartent à zéro à l'ouverture d'un projet.
- **Manuscrit continu** : `DocView` rend le JSON ProseMirror en lecture sans monter d'éditeur (des centaines de scènes). Chargé à l'ouverture de la vue après vidage des enregistrements en attente.
- **Instantanés** : copie du JSON de la scène ; comparaison côté interface (`shared/text-diff.ts`, alignement par plus longue sous-suite sur les paragraphes puis sur les mots, avec garde-fou de taille).

## Correction française (phase 5)

- **Pile** : `SceneEditor` → plugin `GrammarCheck` (renderer) → IPC `grammar:*` → `GrammarService` (processus principal, lié au projet ouvert) → `WorkerGrammarProvider` → `worker.ts` (`worker_thread`) → `GrammalecteEngine` (contexte `vm`). Le processus principal ne fait que relayer ; aucun calcul linguistique hors du worker.
- **Chargement du moteur** : les scripts de Grammalecte sont des modules « objectifiés » conçus pour `importScripts` ; `engine.ts` les exécute dans l'ordre du worker officiel, dans un contexte `vm` sans `process`, `require`, fichiers ni réseau (les données sont lues puis fournies). Le mode « Node » de ces fichiers n'est pas utilisé (partiellement maintenu).
- **Plugin de l'éditeur** (`grammar-extension.ts`) : après 0,7 s sans frappe, le document est découpé en paragraphes (`collectTextBlocks`), seuls ceux dont le texte n'est pas en mémoire sont envoyés (mémoire par texte de paragraphe, 3 000 entrées), puis tous les soulignements sont reconstruits à partir de la mémoire et du document actuel. Position = `position du bloc + 1 + décalage` (chaque caractère du texte d'un bloc vaut une position ; saut de ligne = `\n`). Entre deux vérifications, les décorations suivent le texte (`map`) et sont retirées si le texte signalé a changé.
- **Époque** : le fournisseur incrémente `epoch` à chaque changement de dictionnaire/règles/catégories et à chaque redémarrage ; `check` renvoie l'époque relevée **avant** l'envoi. L'interface écarte un résultat plus ancien que l'époque connue (et refait la demande), adopte une époque plus récente en vidant sa mémoire.
- **Positions** : Grammalecte travaille en NFC sans trait d'union conditionnel ; `text-prep.ts` normalise unité par unité (caractère de base + signes combinants) et recale chaque position sur le texte d'origine.
- **Données** : dictionnaire, règles ignorées et catégories sont dans la base du projet ; ils sont rechargés dans le moteur à chaque ouverture (`ProjectManager.onSessionChange` → `GrammarService.onSessionChange`). Le dictionnaire du moteur est reconstruit (graphe DAWG de Grammalecte) à chaque modification, en quelques millisecondes.
- **Sécurité** : entrées validées (`shared/grammar-validation.ts` : nombre et taille des paragraphes, mots, règles) ; texte jamais exécuté ; sorties du moteur converties en objets simples avant d'être envoyées.

## Monde (phase 6)

- **Lien `@` = marque ProseMirror** (`mention`, attribut `entityId`) sur du texte ordinaire, jamais un nœud : les positions du correcteur (1 caractère = 1 position), les compteurs, `content_text`, la recherche et l'export ne changent pas. La marque est **toujours** dans le schéma (`createEditorExtensions`), même sans options : un document qui contient un lien ne doit jamais être lu en mode dégradé. `inclusive: false` : taper après un lien ne l'allonge pas.
- **Menu `@`** (`mention-extension.ts`) : plugin ProseMirror qui calcule la saisie `@…` avant le curseur à chaque transaction (déclencheur : début de bloc, espace ou ponctuation ouvrante, saisie ne commençant pas par une espace) ; l'état (candidats, index) vit dans le plugin, l'interface (`MentionMenu`) le reçoit par `onSuggest`. Les candidats viennent de `matchMentionCandidates` (pure, `shared/world.ts`) sur la liste de fiches du store : aucune requête pendant la frappe. Le focus ne quitte jamais l'éditeur (choix à la souris sur `mousedown`).
- **Table `mention` dérivée** : recalculée **dans la transaction d'écriture** du texte (`writeContent` → `refreshNodeMentions` : liens @ lus dans le JSON, occurrences cherchées dans `content_text`) — donc aussi pour fusion, scission, restauration d'instantané ; `duplicateNode` recalcule le sous-arbre copié. Un changement de nom, de surnoms ou de détection, une création ou une restauration recalculent la fiche sur toutes les scènes (`rebuildEntityMentions`). Le calcul est **non fatal** pour l'écriture du texte (erreur journalisée) : la donnée dérivée se rétablit à l'enregistrement suivant. Mesuré : ≈ 12 ms par enregistrement pour 300 fiches et 5 000 mots.
- **Détection des occurrences** (`buildDetector`) : une expression par fiche, termes triés du plus long au plus court, bornes `(?<![\p{L}\p{N}_])…(?![\p{L}\p{N}_])`, espaces du terme = toute espace (insécable comprise), apostrophe droite = courbe, **casse respectée**, textes normalisés en NFC. Pas de motif imbriqué (pas de retour arrière explosif).
- **Dictionnaire** : `syncWorldDictionary` (dans la même transaction que toute opération qui peut changer un nom) aligne les lignes `source = 'world'` sur les noms/surnoms des fiches actives (ajouts, retraits) ; `INSERT OR IGNORE` laisse à l'auteur ses propres mots ; arrêt silencieux à la limite de 20 000 mots. La session renvoie `dictionaryChanged` ; `world-ipc.ts` fait relire le dictionnaire au moteur seulement dans ce cas ; l'interface relit l'état de la correction (`grammar-store.load`).
- **Données de fiche** : champs structurés en JSON (clé → texte) ; les clés valides viennent du modèle de la catégorie (`FIELD_TEMPLATES`, en code, étiquettes par i18n), les réponses du questionnaire (ids `qN`) de la catégorie en base. `updateEntity` **fusionne** `fields` et `answers` clé par clé (deux champs enregistrés presque ensemble ne s'écrasent pas) ; `custom` et `timeline` remplacent la liste entière. Chargement : **liste légère** (`EntitySummary`, sans contenu) renvoyée en bloc à chaque opération de structure (`WorldChange`, comme `PlanChange`), **détail à la demande** (`EntityDetail`).
- **Images** : une par fiche, copie dans `assets/world/<id>-<horodatage>.<ext>` (écriture temporaire puis renommage), type reconnu à la signature (PNG, JPEG, GIF, WebP), taille ≤ 8 Mo, nom de fichier relu validé par expression (pas de chemin arbitraire) ; l'ancien fichier n'est effacé qu'une fois la base à jour ; lecture en URL `data:` (la CSP n'autorise pas `file:`).
- **Fiche à la corbeille** : `trashed_at` ; exclue des suggestions `@`, du dictionnaire, de la détection et des décomptes ; restaurée à son lieu englobant s'il est actif, sinon à la racine. Suppression définitive : sauvegarde `auto` d'abord (hors transaction), uniquement depuis la corbeille. Retirer une question du questionnaire qui a des réponses déclenche aussi une sauvegarde.
- **Présence indiquée à la main** : seule saisie de la table `mention` (`manual = 1`), conservée aux recalculs, retirable ; la ligne disparaît quand plus rien ne la justifie.

## Recherche – documentation (phase 7)

- **Modèle** : un document (`research_item`) a un `kind`. Les types écrits (`note`, `url`, `quote`) n'ont pas de fichier ; les autres ont un `asset` (1-1). **Liste légère** (`ResearchItemSummary` : titre, adresse, source, légende, 300 premiers caractères du texte, nom et taille du fichier, étiquettes) renvoyée **en bloc** avec les dossiers et tous les liens (`ResearchChange`) après chaque opération de structure, comme `PlanChange` et `WorldChange` ; **texte complet à la demande** (`research:get`). Le magasin Zustand remplace son état d'un bloc ; la sélection et les filtres survivent tant qu'ils ont un sens.
- **Fichiers** (`research-files.ts`) : type reconnu à la **signature** (image via `sniffImage`, `%PDF-` dans le premier Ko, DOCX = ZIP contenant `word/document.xml`, texte = extension `.txt/.md` **et** UTF-8 valide sans octet nul) ; sinon `file`. Copie dans `assets/research/<uuid>[.ext]` (fichier temporaire, `rename`) ; le chemin relatif stocké est revalidé par expression à chaque lecture : l'interface ne fournit jamais de chemin. Un fichier copié dont l'enregistrement en base échoue est retiré (aucun orphelin). Import : un fichier = une transaction ; l'erreur d'un fichier n'arrête pas les autres (sauf `limit-reached`).
- **Suppression définitive** : sauvegarde `auto` (hors transaction), suppression des lignes dans une transaction, **puis** fichier déplacé dans `assets/trash/` (date = date du déplacement) ; `purgeExpiredAssets` détruit à l'ouverture du projet ce qui a plus de 30 jours ; `resolveAssetPath` remet en place un fichier absent mais présent dans la corbeille (base restaurée d'une ancienne sauvegarde).
- **Lecture** : `research:file` renvoie les octets (`Uint8Array` par IPC) ; image → `Blob` + URL temporaire libérée au démontage (CSP : `img-src blob:`) ; PDF → PDF.js reçoit une **copie** (il transfère le tampon à son worker). `research:preview` fait lire le texte (début, 200 000 caractères) ou le DOCX par le processus principal : l'interface ne reçoit que du texte.
- **PDF** (`PdfViewer.tsx`, chargé par `React.lazy`) : `getDocument({ data, useWorkerFetch: false, useWasm: false })` ; worker = `pdf.worker.min.mjs?url` (fonctionne sous la CSP, sans `worker-src` particulier) ; une page dessinée sur `<canvas>` (largeur ajustée au conteneur via `ResizeObserver`, facteur de zoom, densité de pixels) + calque de texte (`TextLayer`) pour la sélection ; rendu annulé quand la page, le zoom ou la largeur changent. **Ne pas importer `pdf_viewer.css`** (voir PROGRESS).
- **Liens** : table `research_link` (un seul de `node_id` / `entity_id`) ; `LinkedResearch` (inspecteurs de la scène et de la fiche) et `ResearchLinks` (inspecteur du document) lisent la liste `links` du magasin.
- **Panneau de référence** : `reference-store` (ouvert, document) ; `CartableStage` enveloppe toujours son contenu dans `.cartable-split` > `.cartable-split__main` pour qu'ouvrir le panneau **ne remonte pas** l'éditeur (curseur, historique conservés). Le panneau ne lit que : la note / la citation / l'extrait en texte, les fichiers par `ResearchViewer`.
- **Glisser-déposer de fichiers** : `use-file-drop` (compte les entrées/sorties, ne réagit qu'à `Files`), contenu lu par `File.arrayBuffer()` et envoyé **un fichier à la fois** (borne mémoire) ; hors zone prévue, les `dragover`/`drop` de la fenêtre sont neutralisés (`main.tsx`) et `will-navigate` n'autorise que la page de l'application. Un document glissé depuis la liste vers un dossier utilise un type de données propre (`application/x-imagina-research`), distinct des fichiers.
- **Adresses** (`normalizeWebUrl`) : schéma `http(s)` seulement ; ajouté (`https://`) s'il manque ; vérifiée à la saisie (champ enregistré à la sortie, pas à la frappe), dans la validation du processus principal, et **une troisième fois** à l'ouverture (`openUrl`). Jamais de requête réseau.

## Recherche avancée (phase 8)

- **Moteur pur** (`shared/search-engine.ts`) : `compileMatcher` produit une expression JavaScript (`gu` + `i` + `m` en mode regex + `d` si le remplacement utilise des groupes) ; `findAll(texte)` renvoie des positions **dans le texte d'origine**. « Ignorer les accents » = on dépouille texte **et** motif de leurs signes diacritiques (`fold`, avec la table `origin` qui rend chaque position au texte d'origine ; chemin rapide sans copie pour du texte sans caractère ≥ U+00C0) ; en mode littéral « œ » devient « oe ». La même fonction sert à la recherche (aperçu) et au remplacement : les positions concordent par construction.
- **Paragraphes** : `docBlocks(doc)` énumère les blocs de texte du JSON ProseMirror (paragraphes, titres, blocs de code, y compris vides et imbriqués) dans l'ordre du document — **même numérotation que `isTextblock` dans l'éditeur** : une occurrence = (numéro de paragraphe, début, fin). L'éditeur la retrouve avec `findRevealRange` (`position = bloc.pos + 1 + décalage`, comme le correcteur). Pas de correspondance à cheval sur deux paragraphes ; un saut de ligne dans un paragraphe vaut `\n`.
- **Recherche** (`search-store.ts`) : lit les éléments (plan avec JSON, fiches, documents + `research_text`), filtre (`candidateNodes` : parcours en profondeur du plan pour l'ordre, portion, exclusions héritées), balaie chaque texte et regroupe. Plafonds : 500 occurrences par paragraphe, 100 détaillées par élément, 2 000 au total ; on s'arrête **entre deux éléments** (jamais au milieu), donc tout groupe listé est complet. Les filtres du plan (statut, point de vue, lieu, fiche, portion, exclusions) écartent Monde et documents.
- **Délai de garde** (`search-guard.ts`) : `vm.runInNewContext('run()', { run }, { timeout })` — le chien de garde de V8 interrompt une expression régulière à retour arrière catastrophique, **y compris** le code hôte appelé depuis le contexte ; l'erreur devient `search-timeout`. Appliqué à la recherche et au calcul d'un remplacement.
- **Remplacement en deux temps** : `planReplacement` calcule tout **sans écrire** (réécriture du JSON : `rewriteBlock` coupe les nœuds de texte aux bornes de l'occurrence, le texte de remplacement reprend les marques du début de l'occurrence — le lien `@` n'est gardé que si toute l'occurrence est dans le lien —, puis fusionne les nœuds voisins aux marques identiques) ; puis `ProjectSession.replaceAll` fait la sauvegarde `auto` **hors transaction** et `applyReplacement` écrit **en une transaction** (état d'avant dans `replace_change`, `writeContent(…, log = false)` donc index FTS, compteurs et liens du Monde suivent, journal d'écriture intact). Un élément n'est touché que si la requête le désigne (`revisions`, issu de l'aperçu) **et** que sa date de modification n'a pas changé (sinon `stale`). Tout se fait de façon synchrone, sans `await` entre le calcul et l'écriture : aucune écriture ne peut s'intercaler.
- **Annulation** (`undoReplacement`) : un élément est restauré seulement si `updated_at = after_updated_at`, c'est-à-dire pas modifié depuis ; les autres sont laissés tels quels et comptés. L'interface reçoit un `PlanChange` avec `contentChanged`, qui remonte l'éditeur (`editorRevision`).
- **Index du contenu des fichiers** : `indexResearchItem` à l'import (hors transaction de création, non fatal) et `ensureResearchIndex` avant toute recherche qui inclut les documents (rattrapage des projets d'avant la phase 8) ; un fichier illisible a un texte vide, sans nouvel essai. `node_fts` n'est **pas** utilisé par la recherche avancée (voir ADR-015) ; `searchNodeIds` le garde et sert de contrôle de synchronisation.
- **Interface** : `search-store` (Zustand) orchestre : champ → minuterie 250 ms → `flushAll()` → `search.run` ; un compteur de requêtes écarte une réponse périmée. Une occurrence cliquée devient une `RevealRequest` (traitée une seule fois, dans `SceneEditor` : dans `onCreate` pour un éditeur qui vient d'être monté — TipTap place le curseur en fin de texte juste avant —, dans un effet sinon). Le panneau est un volet `position: fixed` non modal (`role="dialog"`, `aria-modal="false"`), l'état est réinitialisé à la fermeture du projet (`Workspace`).

## Mode sans distraction (phase 9)

- **État** : `ui-store.focusMode` (jamais persisté) ; `focus-settings-store` (persisté, `imagina-focus`, validé par `lib/focus-settings.ts`) : machine à écrire, niveau de focus (`off` / `sentence` / `paragraph`), fond (`theme` / `sepia` / `slate`), sons, compteur, plein écran. Police, taille, largeur : `editor-settings-store`. Objectif de séance : `sessionGoal` de l'éditeur.
- **Actions** (`features/focus/focus-actions.ts`) : `enterFocusMode` (exige un projet ouvert et une scène non supprimée ; passe en Cartable / vue « Écrire »), `exitFocusMode`, `toggleFocusMode`. Raccourcis dans `App.tsx` (F11, Échap) ; commandes dans `commands.ts`.
- **`FocusController`** (sans rendu, monté dans `Workspace`) : plein écran de la fenêtre (`window.imagina.setFullScreen` / `onFullScreenChange`, canaux `window:set-full-screen` / `window:full-screen-changed`), sortie si la scène, la vue ou la section ne conviennent plus ou si une recherche est demandée, sons de frappe (`typing-sound.ts` : `soundForKey`, `TypingSounds`).
- **Interface** : `Workspace` pose `data-focus` / `data-focus-bg` ; `focus.css` masque la mise en page (sidebar, plan, inspecteur, barre d'état, en-tête), redéfinit les jetons de couleur pour les fonds propres au mode et dessine la barre, le compteur et le trait de progression. `FocusBar` (+ `use-idle-reveal.ts`, `FocusSettingsPanel`) et `FocusHud` ne sont rendus que dans le mode.
- **Éditeur** : `SceneEditor` reste monté ; il pose `data-focus`, `data-focus-level`, `data-typewriter` et ne rend plus barre d'outils ni compteurs. L'extension `Focus` (`editor/focus-extension.ts`, ajoutée seulement si l'option `focus` est fournie : le schéma ne change pas) fournit les décorations (`buildFocusDecorations`) et le centrage (`handleScrollToSelection`) ; elle lit les réglages à chaque transaction, et une transaction vide est envoyée quand ils changent.
- **Découpage en phrases** : `shared/sentences.ts` (`splitSentences`, `sentenceAt`), pur et testé ; il sert aussi aux statistiques du texte (phase 10).

## Statistiques (phase 10)

- **Données** : `writing_log` (jour local : ajoutés / supprimés, mots et signes, depuis la phase 2) et `writing_session` (migration 8). `writeContent(…, log = true)` alimente les deux dans la transaction d'écriture ; la séance est non fatale. Le projet porte en plus la date limite (`setting` `goal.deadline`, validée à la lecture).
- **IPC** (`stats-ipc.ts`) : `stats:overview` (jour courant, journal complet, 1 000 dernières séances, objectifs), `stats:text` (périmètre : manuscrit ou un élément), `stats:set-deadline`, `stats:export-csv` (contenu fourni par l'interface, emplacement choisi dans la boîte de dialogue native, BOM UTF-8, écriture atomique). Validation dans `shared/stats-validation.ts`.
- **Moteur pur** (`shared/stats-engine.ts`) : `resolvePeriod`, `fillDays`, `bucketPoints` / `chooseBucket`, `cumulative`, `summarize`, `computeStreaks`, `buildHeatmap`, `recentPace` / `computeProjection`, `planSession` / `summarizeSessions`, `computePlanStats`, `toCsv` & co. Tout est testé sans base ni interface. `shared/text-stats.ts` : `analyzeText`.
- **Interface** (`features/stats/`) : `StatsNav` (trois vues), `StatsFilters` (une ligne : période, unité, export), `StatsStage` (relit à l'entrée), `WritingView` (+ `GoalCard`, chiffres clés, `ChartCard` avec bascule graphique / tableau), `PlanView`, `TextView`. Graphiques en SVG (`charts/` : `BarsChart`, `CumulativeChart`, `HeatmapChart`, info-bulle, mesure de la largeur) ; `scale.ts` (graduations rondes, tracé des barres, repérage du pointeur), `labels.ts`, `color.ts` (encre lisible sur la couleur d'un statut), `csv-actions.ts`. `stats-store` persiste vue, unité, période et l'option « répétitions » (`imagina-stats`, validé à la lecture) ; il est remis à zéro à la fermeture du projet, et les réponses tardives sont ignorées.

## Export (phase 11)

- **Chaîne** : base (`loadExportSource` : plan hors corbeille, texte, statuts) → **modèle intermédiaire** (`export/model.ts` : périmètre, filtre par statut avec héritage chapitre → partie, numérotation, typographie, lecture du JSON ProseMirror en blocs et segments) → un **rendu par format**. La sélection, la numérotation et la typographie sont donc faites **une seule fois** : tous les formats disent la même chose. `shared/export.ts` (types, valeurs par défaut, modèles intégrés, `effectiveOptions`) et `shared/export-validation.ts` (relecture tolérante, bornes) sont partagés avec l'interface.
- **Modes** : `effectiveOptions` impose au brouillon une mise en forme simple (`DRAFT_STYLE`) et retire du final tout ce qui est annotation (synopsis, notes, statut, numéros, filigrane) — à un seul endroit, utilisé par tous les rendus.
- **Formats** : TXT / Markdown (`text.ts`) ; HTML autonome (`html.ts` : une feuille de style, aucun script ni ressource externe, CSP stricte dans le document) ; **PDF** = ce même HTML imprimé par Chromium (`export-pdf.ts`), avec `@page` pour la taille, les marges, le numéro de page et l'en-tête (boîtes de marge CSS : pas de numéro sur la couverture et la page de titre, filigrane sur toutes les pages, signets et PDF balisé) ; **DOCX** (`docx.ts`) : paquet Office écrit à la main, styles Word réels, première section sans en-tête ni numéro pour couverture et page de titre, table des matières native préremplie ; **EPUB 3** (`epub.ts`) : un fichier XHTML par partie / chapitre, `nav.xhtml` imbriqué, `toc.ncx`, métadonnées Dublin Core, couverture, `mimetype` en premier et non compressé.
- **ZIP** (`zip-writer.ts`) : écrivain sans dépendance, **entrée par entrée** (la mémoire ne contient jamais toute l'archive), écriture atomique (`.partial` puis renommage), pas de ZIP64 (au-delà de 4 Gio ou 65 535 fichiers : refus net).
- **Aperçu** : `renderPreview` compose le livre entier (décompte exact) mais ne rend que les 40 premières scènes ; le document est affiché dans un `<iframe sandbox="">` mis à l'échelle (`previewWidthPx`). Texte / Markdown : le texte exporté dans un `<pre>`.
- **Couverture** : une par projet, PNG ou JPEG reconnus **à la signature** (jamais à l'extension), ≤ 10 Mo, copiée dans `assets/export/` (donc dans l'archive).
- **Archive** : `VACUUM INTO` (base cohérente même ouverte) + tout `assets/` (liens symboliques et temporaires ignorés) sous un dossier `Titre.imagina/` prêt à rouvrir, + `LISEZMOI.txt` ; sauvegardes automatiques exclues.
- **Interface** (`features/export/`) : `ExportNav` (modèles, archive), `ExportStage` (format, mode, pied avec résultat), `ScopePicker` (arbre à cases à trois états, statuts ; logique pure dans `scope.ts`), `OptionsForm` (réglages affichés selon `export-fields.ts`), `PreviewPane`, `SaveTemplateDialog`. `export-store` mémorise les réglages (`imagina.export`, relus par `readTemplateOptions`) mais **jamais** le périmètre ; les réponses d'aperçu tardives sont ignorées.

## Paramètres et raccourcis (phase 12a)

- **Réglages d'interface** : restent des stores Zustand `persist` (`editor-settings-store`, `focus-settings-store`, `ui-store`, `shortcuts-store`), validés à la lecture ; la section Paramètres (`features/settings/`) est une simple vue sur ces stores (ADR-019).
- **Réglages de l'application côté processus principal** : `settings.json` (dossier utilisateur) lu / écrit par `data/app-settings.ts` (écriture atomique, lecture tolérante, validation `shared/app-settings.ts`). `ProjectManager` possède `getSettings` / `updateBackupSettings` : il réinstalle la minuterie de copie automatique et transmet la **politique de rétention** (`RetentionPolicy`) à la session ; `createBackup` / `pruneBackups` / `selectBackupsToDelete` la reçoivent en paramètre (valeurs par défaut identiques à l'ancien comportement).
- **IPC** : `settings:get`, `settings:set-backup` (validation **stricte** : une valeur invalide est refusée, pas corrigée), `backup:open-folder` (`shell.openPath` sur le dossier du projet seulement), `project:check-integrity` (`checkIntegrity` dans `data/database.ts`).
- **Raccourcis** : `lib/shortcuts.ts` (pur : `eventToCombo`, `comboProblem`, `resolveBindings`, `findConflict`, `sanitizeOverrides`, défauts) ← `store/shortcuts-store.ts` (overrides par action, `recording`) ← `features/commands/use-shortcuts.ts` (**une seule** écoute `keydown` globale dans `App`) → `shortcut-actions.ts` (`runShortcut` : les quelques actions particulières — palette, recherche avec sélection, `F3` — puis la commande de même identifiant dans `buildCommands`). Un id de raccourci = un id de commande ; ajouter un raccourci à une nouvelle commande = l'ajouter à `SHORTCUT_IDS` et `DEFAULT_SHORTCUTS`.
- **Interface** : `SettingsNav` (catégories), `SettingsStage` + une page par catégorie, `SettingRow` (ligne étiquette / aide / contrôle), `ShortcutsPage` (enregistrement par écoute `keydown` en capture, qui suspend les raccourcis globaux via `recording`).

## Import et restauration (phase 12b)

- **Chaîne** : fichier → lecteur du format → **blocs intermédiaires** (`ImportBlock` : titre à niveau, paragraphe, citation, liste, séparateur ; segments de texte avec gras / italique / souligné) → `buildPlan` (parties, chapitres, scènes selon `ImportOptions`) → `flattenPlan` (éléments numérotés pour l'aperçu) ou `toInsertTree` (documents de l'éditeur) → `ProjectSession.importManuscript` → `insertImported`. Le découpage est décidé **une seule fois**, quel que soit le format ; l'aperçu et l'import passent par la même fonction.
- **Niveaux de titre** : 0 = style « Titre » de Word (ignoré avant le premier chapitre), 1 à 9 = titres, 101 / 102 = parties / chapitres repérés à la main (`detectTitles`, appliqué à la demande sur les paragraphes courts). Niveau de chapitre `L` : titres `1..L-1` = parties (à la racine), titres `L` = chapitres, plus bas = intertitres du texte (ramenés aux niveaux 1 à 3 de l'éditeur, relativement au plus haut niveau de la scène). Le texte avant le premier chapitre forme un chapitre « Début du document ».
- **Import en attente** : `PendingImport` (un seul, rattaché au dossier du projet ouvert au moment du choix) ; le jeton est un UUID, validé à chaque appel ; l'interface ne fournit jamais de chemin (la boîte de dialogue est native) ni de contenu. `import:apply` **recalcule** le plan depuis les blocs gardés côté processus principal et ne prend de l'interface que les options, les clés écartées et la partie d'accueil.
- **Écriture** : `importManuscript` = copie `auto` (hors transaction) puis une transaction `BEGIN IMMEDIATE` : insertion des éléments, `writeContent(…, log = false)` pour chaque scène (index plein texte, compteurs et liens du Monde suivent ; journal d'écriture et séances intacts). `canBeChildOf` revalide la hiérarchie : une scène importée ne peut pas aller dans une partie, etc.
- **Restauration** : `ZipFile` lit le répertoire central puis chaque entrée à la demande (`pread`) ; `planRestore` (pur, sans disque) valide **tous** les noms avant la première écriture ; l'extraction écrit dans `.imagina-restauration-….partial/projet`, vérifie la base (`isDatabaseFileHealthy`), choisit un nom libre (`uniqueProjectDir`) et renomme ; le dossier temporaire est supprimé dans tous les cas. Le projet est ensuite ouvert par `ProjectManager.open` comme n'importe quel projet (migrations, détection de projet trop récent).

## Performance et accessibilité (phase 12c)

- **Chargement différé** : `lib/deferred.tsx` (`React.lazy` + `Suspense` à repli vide) ; les parties de l'espace de travail sont déclarées dans `features/workspace/lazy-parts.ts`, l'éditeur / le manuscrit / le panneau de référence dans `CartableStage.tsx`, l'espace de travail lui-même dans `App.tsx`. **Règle** : un module chargé dès le démarrage (stores, palette, raccourcis) n'importe **rien** de l'éditeur à l'exécution (`import type` seulement) — sinon ProseMirror revient dans le bundle principal. Exemple : `editor/mention-at.ts`.
- **Styles** : `src/renderer/src/styles.ts` importe toutes les feuilles, dans un ordre fixe ; les modules gardent leurs propres `import '….css'` (dédoublonnés par le bundler). Voir ADR-021 et PROGRESS.
- **Apparence** : `lib/appearance.ts` (valeurs, validation, `applyAppearance`) ← `ui-store` (persisté avec le thème) ← `use-theme.ts` qui pose `--ui-scale` et les attributs `data-contrast` / `data-motion` sur `<html>`. Les jetons de couleur sont dans `design-system/themes.css` (clair, sombre, contraste renforcé, thèmes de page `[data-editor-theme]`) ; le mouvement passe par les trois variables `--duration-*`.
- **Page d'écriture** : champ `theme` de `EditorSettings` (`auto` | `paper` | `sepia`) → attribut `data-editor-theme` (`editorThemeAttr`) sur `.scene-editor__scroll`, `.manuscript` et l'aperçu des réglages.
- **Focus** : `lib/modal-focus.ts`, installé une fois par `App` ; liens d'évitement et focus du titre dans `Workspace.tsx`. Les zones ciblées par programmation (`#stage`, `#nav-panel`, `#section-title`) ont `tabIndex={-1}`.
- **Tests** : `tests/unit/contrast.test.ts` (WCAG sur les feuilles), `modal-focus.test.ts`, `appearance.test.ts` ; e2e `accessibility.spec.ts` (axe-core + clavier) et `large-project.spec.ts` (600 scènes). Un test e2e qui évalue du code dans la page en TypeScript ajoute `/// <reference lib="dom" />` (le projet « node » n'a pas les types du DOM).

## Données et fiabilité

- **Une écriture = une transaction** (`BEGIN IMMEDIATE`) : contenu, texte brut, compteurs, index plein texte (déclencheurs) et journal d'écriture sont atomiques. Contenu identique → aucune écriture.
- **Cycle de vie** : ouverture → lecture de `session.clean` → (si `false`) `integrity_check` → (si KO ou fichier illisible) restauration de la dernière sauvegarde saine → migrations (sauvegarde `pre-migration` d'abord) → `session.clean = false` → travail → fermeture : sauvegarde si modifié, `session.clean = true`, checkpoint WAL.
- **Fermeture de fenêtre** : le processus principal retient `close`, envoie `app:flush-request`, attend `app:flush-done` (4 s max), ferme le projet, puis ferme la fenêtre. Filet : `will-quit`.
- **Erreurs IPC** : jamais d'exception brute côté interface ; `Result<T>` avec un code (`shared/errors.ts`) traduit via `errors.<code>` dans `fr.json`.
- **Chemins** : `projects.open(path)` n'accepte qu'un chemin présent dans les projets récents ; sinon boîte de dialogue native.

## IA optionnelle (phases 13a et 13b, ADR-022 et ADR-023)

Désactivée par défaut ; deux interrupteurs (global dans `settings.json`, par projet dans la table `setting`) ; un fournisseur distant exige un consentement explicite. Les appels réseau se font **dans le processus principal** (`ai/ai-service.ts`) derrière l'interface `AiProvider` (Ollama, OpenRouter) ; l'interface (renderer) n'a pas d'accès réseau (CSP `connect-src 'self'`) et ne reçoit jamais la clé d'API.

```
renderer (ai-store, ai-assist-store, AiPage, AiDialog, AiAssistDialog) ──IPC ai:*──▶ ai-ipc.ts ──▶ AiService ──▶ OllamaProvider ──▶ http://127.0.0.1:11434
        ▲                                                    │              └─▶ OpenRouterProvider ─▶ https://openrouter.ai/api/v1
        └──────────── événements ai:stream (delta/done/error)┘  SecretStore ◀─ safeStorage (trousseau) ; ai-key.bin chiffré
```

- **IPC** : `ai:state`, `ai:update-settings`, `ai:set-key`, `ai:clear-key`, `ai:set-project-enabled`, `ai:models`, `ai:chat` et `ai:assist` (rendent la main aussitôt), `ai:cancel` ; événements `ai:stream`. Validation stricte dans `shared/ai.ts` (réglages, clé, conversation bornée à 40 messages / 80 000 signes).
- **Réglages** (`AppSettings.ai`) : `enabled`, `provider`, `ollamaUrl`, `ollamaModel`, `openrouterModel`, `remoteConsent`. **La clé n'est jamais dans `settings.json`.**
- **13b – aide à l'écriture** (ADR-023) : `ai:assist` (`{ requestId, task: 'rephrase' | 'describe', text, instruction }`, validé par `parseAssistRequest`, aucun champ en plus) → `AiService.startAssist` → `ai/prompts.ts` fabrique les messages (consignes de la tâche, passage entre `<passage>`, rappel). Côté interface : `store/ai-assist-store.ts` (fenêtre, phases `compose → streaming → done | error`, une réponse partielle est jetée), `features/ai/AiAssistDialog.tsx` (chargée à la demande), `features/ai/ai-apply.ts` (lecture de la sélection, application en **une transaction** ProseMirror, vérification que le texte visé n'a pas changé), boutons de la barre d'outils, commandes `ai-rephrase` / `ai-describe` et raccourcis du même nom. Le renderer ne fournit ni consigne ni message `system`.
