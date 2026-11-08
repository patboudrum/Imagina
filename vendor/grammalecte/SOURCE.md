# Grammalecte (code tiers)

Moteur de correction orthographique et grammaticale du français, utilisé par IMAGINA (phase 5).

| | |
| --- | --- |
| Projet | Grammalecte, par Olivier R. — https://grammalecte.net |
| Version | 2.3.0 |
| Licence | GPL v3 (voir `LICENSE.txt`) ; `graphspell/dawg.js` est sous MPL 2 (mention dans son en-tête) |
| Origine des fichiers | Extension Firefox officielle `grammalecte_fr-2.3.0.xpi`, publiée sur addons.mozilla.org (licence déclarée : GNU General Public License v3.0 only) |
| SHA-256 du `.xpi` | `443030004dbf62ecd5fc42f7b96872b96c9e3765f1cba4704a2a4170bb945256` |
| Texte de licence | `LICENSE.txt` extrait de l'archive officielle `Grammalecte-fr-v2.3.0.zip` (grammalecte.net) |
| Récupéré le | 2026-11-07 |

## Pourquoi cette origine

Grammalecte n'est pas publié sur npm. Le moteur JavaScript n'est distribué que dans les extensions
(Firefox, Thunderbird). Le dossier `grammalecte/` de l'extension contient exactement les modules du
moteur ; ils sont repris ici **sans aucune modification** (comparaison octet par octet avec le `.xpi`).

## Fichiers conservés

- `fr/` : `gc_engine.js`, `gc_functions.js`, `gc_options.js`, `gc_rules.js`, `gc_rules_graph.js`,
  `cregex.js`, `conj.js`, `mfsp.js`, `phonet.js` et les données `conj_data.json`, `mfsp_data.json`,
  `phonet_data.json`.
- `graphspell/` : `helpers.js`, `str_transform.js`, `char_player.js`, `lexgraph_fr.js`, `ibdawg.js`,
  `spellchecker.js`, `tokenizer.js`, `dawg.js` (construction du dictionnaire personnel) et le
  dictionnaire `_dictionaries/fr-allvars.json` (orthographes classique et rectifiée).
- `text.js`, `README.txt`, `LICENSE.txt`.

## Fichiers écartés (inutiles pour la correction)

Thésaurus, générateur de conjugaison, formateur de texte, tests du moteur, dictionnaires
`fr-classic.json` / `fr-reform.json`, fusion de dictionnaires, et tout le code propre à l'extension
(interface, panneaux, scripts de contenu).

## Utilisation dans IMAGINA

Les fichiers sont chargés dans un contexte `vm` isolé à l'intérieur d'un `worker_thread`, dans le même
ordre que le worker officiel de l'extension (`src/main/grammar/engine.ts`). Le moteur n'a accès ni à
`process`, ni à `require`, ni au système de fichiers, ni au réseau.

## Avant toute distribution

- Reprendre les mentions de licence de ce dossier dans les notices de l'application.
- Vérifier la licence du dictionnaire (`fr-allvars.json`, dérivé du lexique Dicollecte) sur le site du
  projet : elle n'a pas été vérifiée ici.
- Pour mettre à jour : télécharger le nouveau `.xpi`, vérifier son empreinte, remplacer les fichiers et
  relancer `npm test` (le test `GRAMMAR_OPTIONS reprend exactement les valeurs par défaut du moteur`
  détecte un changement des catégories).
