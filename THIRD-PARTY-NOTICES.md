# Notices des composants tiers

IMAGINA — Copyright © 2026 Patrick Boutin — est un logiciel libre, distribué sous **GNU General Public License version 3 ou, à votre choix, toute version ultérieure** (GPL-3.0-or-later). Le texte complet est dans [`LICENSE`](LICENSE).

Ce fichier recense les composants d'autres auteurs livrés avec l'application, leur licence et l'endroit où trouver leur texte et leurs sources.

## Grammalecte (correcteur orthographique et grammatical)

|             |                                                                                                                                                                                                                                   |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projet      | Grammalecte 2.3.0, par Olivier R. — <https://grammalecte.net>                                                                                                                                                                     |
| Licence     | **GPL v3** pour le moteur (texte : [`vendor/grammalecte/LICENSE.txt`](vendor/grammalecte/LICENSE.txt)) ; **MPL 2.0** pour `graphspell/dawg.js` (mention dans son en-tête, texte : [`licenses/MPL-2.0.txt`](licenses/MPL-2.0.txt)) |
| Emplacement | [`vendor/grammalecte/`](vendor/grammalecte/), copié **sans modification** ; origine et empreinte SHA-256 : [`vendor/grammalecte/SOURCE.md`](vendor/grammalecte/SOURCE.md)                                                         |
| Sources     | Les fichiers livrés sont du JavaScript lisible, identique à celui de l'extension Firefox officielle ; dépôt et historique sur <https://grammalecte.net>                                                                           |
| Copyright   | © Olivier R. et contributeurs de Grammalecte. Grammalecte est un fork de Lightproof (László Németh), selon son fichier `README.txt`.                                                                                              |

## Dictionnaire français Dicollecte (`fr-allvars.json`)

|           |                                                                                                                                                                                                                                                                                                                         |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fichier   | [`vendor/grammalecte/graphspell/_dictionaries/fr-allvars.json`](vendor/grammalecte/graphspell/_dictionaries/fr-allvars.json) (orthographes classique et rectifiée, 515 637 entrées)                                                                                                                                     |
| Licence   | **Mozilla Public License 2.0** — texte : [`licenses/MPL-2.0.txt`](licenses/MPL-2.0.txt)                                                                                                                                                                                                                                 |
| Copyright | © Olivier R. et les contributeurs de Dicollecte (depuis 2007 ; liste : <https://grammalecte.net/members.php?prj=fr>)                                                                                                                                                                                                    |
| Sources   | Le dictionnaire est compilé à partir de la base de données Dicollecte. Lexique source (version 7.7) et dictionnaires Hunspell : <https://grammalecte.net/dic/lexique-grammalecte-fr-v7.7.zip>, <https://grammalecte.net/dic/hunspell-french-dictionaries-v7.7.zip> ; projet : <https://grammalecte.net/home.php?prj=fr> |

La licence a été vérifiée dans les fichiers `README_lexique.txt` et `README_dict_fr.txt` de la version 7.7 et dans l'en-tête des fichiers `.aff` (« licence MPL 2.0 »). La MPL 2.0 est compatible avec la GPL v3 (elle désigne la GPL comme « licence secondaire »). Le fichier `fr-allvars.json` n'étant pas modifié par IMAGINA, la source de ce composant reste celle du projet Dicollecte indiquée ci-dessus.

## Polices

Inter (© The Inter Project Authors) et Literata (© The Literata Project Authors), sous **SIL Open Font License 1.1**, embarquées via les paquets `@fontsource-variable/inter` et `@fontsource-variable/literata`. Le texte de la licence figure dans [`licenses/npm-notices.txt`](licenses/npm-notices.txt).

## Bibliothèques JavaScript (npm)

React, TipTap, ProseMirror, i18next, Zustand, Lucide, PDF.js et leurs dépendances, soit **58 paquets** sous licences MIT, ISC, Apache-2.0 et OFL-1.1 : liste, versions, adresses des sources et textes de licence complets dans [`licenses/npm-notices.txt`](licenses/npm-notices.txt). Ce fichier est **généré** (`npm run notices`) et doit être régénéré quand une dépendance d'exécution change.

## Electron et Chromium

L'application empaquetée contient Electron (MIT) et Chromium (licences multiples). Leurs textes sont fournis par l'empaquetage dans les fichiers `LICENSE.electron.txt` et `LICENSES.chromium.html` (phase 14).

## Outils de développement

Vite, Vitest, Playwright, ESLint, Prettier, electron-builder, axe-core (MPL 2.0, tests d'accessibilité) et autres ne sont **pas livrés** avec l'application ; ils ne servent qu'à la construire et à la tester.
