# IMAGINA

Studio d'écriture de romans et de nouvelles, en français. Application de bureau (Windows 11 et Linux), 100 % locale et hors ligne.

Documentation de projet : [`docs/PROGRESS.md`](docs/PROGRESS.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/DECISIONS.md`](docs/DECISIONS.md), [`docs/WIREFRAMES.md`](docs/WIREFRAMES.md).

## Prérequis

- Node.js ≥ 24 et npm (la base de données utilise le module intégré `node:sqlite`, aussi présent dans Electron 45).
- Linux : Fedora KDE (Wayland ou X11). Windows 11.

## Installation

```bash
npm install
# Si le binaire Electron n'a pas été téléchargé (scripts npm bloqués) :
node node_modules/electron/install.js
```

## Lancement

```bash
npm run dev      # développement avec rechargement à chaud
npm run build    # compile vers out/
npm run start    # lance l'application compilée
```

> Dans un terminal de VS Code, la variable `ELECTRON_RUN_AS_NODE` est définie et empêche Electron de démarrer. Les scripts `dev` et `start` la retirent automatiquement ; si vous lancez `electron` à la main : `unset ELECTRON_RUN_AS_NODE`.

## Qualité et tests

```bash
npm run typecheck    # TypeScript strict (main + renderer)
npm run lint         # ESLint
npm run format       # Prettier
npm test             # tests unitaires (Vitest)
npm run test:e2e     # build + test e2e Electron (Playwright)
npm run check        # typecheck + lint + tests unitaires
```

L'intégration continue ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) lance sur GitHub, à chaque envoi sur `master` et à chaque demande de fusion, sous **Linux et Windows** : `format:check`, `npm run check`, la compilation et les tests e2e (affichage virtuel `xvfb` sous Linux).

## Projets

Un projet est un dossier `Titre.imagina/` : `project.db` (SQLite, source de vérité), `assets/` (fichiers importés), `backups/` (sauvegardes rotatives). Pour sauvegarder un projet, copiez simplement le dossier **application fermée** (ou utilisez les copies de `backups/`, qui contiennent la base mais **pas encore les fichiers de `assets/`** : images des fiches du Monde, documents de recherche). Les fichiers d'un document de recherche supprimé définitivement attendent 30 jours dans `assets/trash/` avant d'être effacés.

## Correction française

Le correcteur est **Grammalecte** (GPL-3.0), copié tel quel dans `vendor/grammalecte/` (origine, empreinte et licences : `vendor/grammalecte/SOURCE.md`) ; il n'y a rien à installer. Il tourne dans un `worker_thread` : la frappe n'est jamais ralentie.

## Recherche

`Ctrl+Maj+F` (ou la loupe de l'en-tête, ou la palette `Ctrl+K`) ouvre le panneau de recherche : texte des scènes, plan, Monde et documents ; options casse / mot entier / expression régulière / accents ; filtres ; **remplacer** avec aperçu, confirmation, sauvegarde préalable et **annulation** ; recherches enregistrées. `F3` / `Maj+F3` : occurrence suivante / précédente.

## Écrire sans distraction

`F11` (ou le bouton ⤢ de l'en-tête du Cartable, ou la palette) : plein écran, seul le texte reste. Une barre discrète réapparaît quand on bouge la souris : **mode machine à écrire** (ligne courante centrée), **focus** sur la phrase ou le paragraphe, thème, fond (sépia, ardoise), largeur de colonne, police, objectif de séance, compteur de mots, sons de frappe (désactivés par défaut). `Échap` ou `F11` pour sortir ; le texte est enregistré comme d'habitude.

## Statistiques

Section **Statistiques** de la barre latérale, trois vues. **Écriture** : mots (ou signes) écrits **par jour** — le net : les suppressions sont déduites —, objectif du projet avec **fin estimée** au rythme des 30 derniers jours et **date limite**, série de jours consécutifs, moyennes, meilleur jour, barres, courbe cumulative, calendrier de chaleur, séances (temps d'écriture et vitesse). Filtres : 7 jours, 30 jours, année, tout, période personnalisée. **Plan** : mots par chapitre et scène, objectifs, répartition par statut. **Texte** : phrases, longueur moyenne, vocabulaire, mots les plus fréquents, et, sur demande, échos et expressions répétées (manuscrit entier ou un élément). Chaque graphique a son **tableau** ; **Exporter** produit un CSV (séparateur `;`, ouvrable directement dans Excel / LibreOffice).

## Export

Section **Export** : **PDF, EPUB 3, Word (DOCX), TXT, Markdown, HTML**, en mode **Brouillon** (mise en forme simple, avec synopsis, notes, statuts, numéros de scène, filigrane) ou **Final** (page de titre, sommaire, numéros de page, en-tête, typographie française, sans notes). Périmètre : tout le manuscrit ou une sélection de parties, chapitres et scènes, filtrés par **statut**. **Aperçu** avant d'exporter, **modèles** intégrés et personnels, **couverture** (PNG ou JPEG). **Créer une archive ZIP** sauvegarde le projet entier (texte, fiches, images, documents de recherche) ; pour le retrouver, utiliser **Restaurer une archive…** sur l'écran d'accueil (ou décompresser l'archive puis ouvrir le dossier `.imagina`). Le PDF est imprimé par Chromium (rien n'est envoyé nulle part) ; pour l'EPUB, passer `epubcheck` avant une publication.

## Importer un manuscrit, restaurer une archive

Dans le plan du Cartable, **Importer** (ou la palette `Ctrl+K`) lit un fichier **Word (.docx), Markdown (.md) ou texte (.txt)** : une boîte d'**aperçu** montre les parties, chapitres et scènes qui seront créés (niveau de titre des chapitres, séparateurs de scène, intertitres, titres écrits à la main, typographie française) et permet d'écarter des éléments. L'import **ajoute à la fin du plan** sans rien modifier d'existant, après une copie de sécurité. **Restaurer une archive…** (écran d'accueil) rouvre un projet depuis l'archive ZIP de la section Export, dans un **nouveau** dossier choisi (un projet existant n'est jamais écrasé) ; les archives aux chemins ou fichiers dangereux sont refusées.

## Paramètres et raccourcis

`Ctrl+,` ouvre les **Paramètres** : thème, réglages de l'éditeur et du mode sans distraction, correction (global et par projet, dictionnaire), **sauvegardes** (fréquence de la copie automatique, nombre de copies conservées, copie immédiate, dossier, vérification d'intégrité du projet) et **raccourcis clavier personnalisables**. Défauts : `Ctrl+K` / `Ctrl+P` palette, `Ctrl+1` … `Ctrl+5` sections, `Ctrl+Maj+F` recherche, `F3` / `Maj+F3` occurrence suivante / précédente, `F11` sans distraction, `Alt+N` nouvelle scène, `Alt+Maj+N` nouveau chapitre, `Alt+S` instantané, `Ctrl+E` Export — tous modifiables ; la palette les affiche. Les réglages de sauvegarde sont dans `settings.json` du dossier utilisateur de l'application ; les autres réglages d'interface sont mémorisés par l'interface.

## Assistant IA (facultatif)

Désactivé par défaut. **Paramètres › Assistant IA** : l'activer, choisir **Ollama** (modèle local : rien ne quitte l'ordinateur) ou **OpenRouter** (clé d'API personnelle, chiffrée par le trousseau du système ; il faut **accepter explicitement** l'envoi des messages). Une fenêtre de conversation (bouton ✦ de l'en-tête ou palette) permet de discuter avec le modèle : **seul ce que vous y écrivez est transmis, jamais le manuscrit**. L'IA se coupe aussi **par projet**. Dans l'éditeur, **Reformuler la sélection** (`Alt+Maj+R`) et **Aider à décrire** (`Alt+Maj+D`) montrent le texte qui sera envoyé et affichent une **proposition** que vous acceptez, refusez ou copiez : rien n'est modifié sans votre geste, et `Ctrl+Z` annule.

## Licence

Copyright © 2026 Patrick Boutin.

IMAGINA est un logiciel libre, sous licence **GNU GPL version 3 ou ultérieure** ([`LICENSE`](LICENSE)). Il embarque Grammalecte (GPL v3), le dictionnaire français Dicollecte (MPL 2.0) et des bibliothèques sous licences libres : voir [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md) et [`licenses/`](licenses/). Après un changement de dépendance d'exécution : `npm run notices`.

## Télécharger

Les installeurs de chaque version sont sur la page [**Releases**](https://github.com/patboudrum/Imagina/releases/latest) du dépôt : `IMAGINA-<version>-win-x64.exe` (Windows 11), `IMAGINA-<version>-linux-x86_64.rpm` (Fedora) et `IMAGINA-<version>-linux-x86_64.AppImage` (autre Linux), avec `SHA256SUMS.txt` pour vérifier les fichiers. Notes de chaque version : [`docs/releases/`](docs/releases/).

## Packaging et installation

```bash
npm run pack   # dossier non compressé (dist/win-unpacked ou dist/linux-unpacked), pour essayer vite
npm run dist   # installeur / paquets du système courant, dans dist/
npm run icon   # régénère build/icon.png depuis build/icon.svg
```

Chaque système construit ses propres paquets : **Windows** → `IMAGINA-<version>-win-x64.exe` (installeur NSIS) ; **Linux** → `IMAGINA-<version>-linux-x86_64.AppImage` et `.rpm`. Sur GitHub, le workflow « Paquets » les construit sur les deux systèmes, installe réellement l'installeur Windows pour rejouer les tests, puis conserve les fichiers comme artefacts.

**Publier une version** (une personne qui a les droits sur le dépôt) :

1. Changer `version` dans `package.json` et écrire `docs/releases/v<version>.md` (notes de version) ; commiter et pousser sur `master`.
2. Créer et pousser l'étiquette : `git tag v<version>` puis `git push origin v<version>`.
3. Le workflow « Paquets » construit les installeurs, calcule `SHA256SUMS.txt` et crée la version en **brouillon** (invisible du public) sur la page Releases ; un test et le workflow refusent une étiquette qui ne correspond pas à `package.json` ou sans notes.
4. Relire le brouillon, puis le **publier** depuis GitHub. Pour recommencer : supprimer le brouillon et l'étiquette (`git push origin :v<version>`).

**Prérequis pour construire les paquets Linux** (le RPM est fabriqué par l'outil `fpm`, que `electron-builder` télécharge) :

- _Fedora_ : `sudo dnf install rpm-build libxcrypt-compat`. Sans `libxcrypt-compat`, la construction s'arrête avec « error while loading shared libraries: libcrypt.so.1 » : l'AppImage est produit mais pas le RPM.
- _Ubuntu / Debian_ (ce que fait la CI) : `sudo apt-get install rpm`.

Pour essayer l'application empaquetée avec les tests e2e : `IMAGINA_APP_EXECUTABLE=<chemin de l'exécutable> npx playwright test`.

**Installer.** L'application **n'est pas signée** (projet personnel) et ne se met pas à jour toute seule.

- _Windows_ : lancer l'installeur. Windows SmartScreen affiche « Windows a protégé votre ordinateur » : cliquer sur **Informations complémentaires**, puis **Exécuter quand même**. L'installation se fait pour l'utilisateur courant, sans droits administrateur.
- _Fedora (RPM)_ : `sudo dnf install ./IMAGINA-<version>-linux-x86_64.rpm`.
- _Autre Linux (AppImage)_ : `chmod +x IMAGINA-<version>-linux-x86_64.AppImage` puis l'exécuter (nécessite FUSE 2, ou `--appimage-extract-and-run`).
