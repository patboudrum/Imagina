# IMAGINA – Wireframes (phases 1, 3, 4 et 6)

Maquettes textuelles des écrans (phase 1 : accueil, fenêtre, palette ; phase 3 : éditeur). Elles servent de référence pour l'UI ; les contenus réels arrivent dans les phases suivantes.

## 1. Écran d'accueil

Action principale : **Nouveau projet**.

```
┌──────────────────────────────────────────────────────────────────────┐
│  IMAGINA                                              [☾ Thème] [⚙]  │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│            Bonjour. Qu'allez-vous imaginer aujourd'hui ?             │
│                                                                      │
│              [ ＋ Nouveau projet ]   [ Ouvrir un projet… ]            │
│                                                                      │
│   Projets récents                                                    │
│   ┌──────────────┐  ┌──────────────┐  ┌──────────────┐               │
│   │ (couverture) │  │ (couverture) │  │ (couverture) │               │
│   │ Titre        │  │ Titre        │  │ Titre        │               │
│   │ 42 100 mots  │  │ 8 300 mots   │  │ …            │               │
│   └──────────────┘  └──────────────┘  └──────────────┘               │
│                                                                      │
│   (état vide : « Aucun projet récent pour le moment. »)              │
└──────────────────────────────────────────────────────────────────────┘
```

Phase 1 : l'écran est présent avec états vides ; la création/ouverture réelle arrive en phase 2.
Un bouton « Entrer dans l'espace de travail (aperçu) » permet de tester la navigation.

## 2. Fenêtre principale (espace de travail)

```
┌────┬───────────────────┬───────────────────────────────┬─────────────┐
│ 📓 │ Panneau de        │                               │ Inspecteur  │
│ 🌍 │ navigation        │     Zone centrale             │ (masquable) │
│ 🔎 │ (arborescence de  │     (contenu de la section)   │             │
│ 📊 │  la section)      │                               │             │
│ ⤓  │                   │                               │             │
│ ⚙  │                   │                               │             │
├────┴───────────────────┴───────────────────────────────┴─────────────┤
│ Barre d'état : Enregistré ✓ · mots · thème                           │
└──────────────────────────────────────────────────────────────────────┘
```

Barre latérale : Cartable, Monde, Recherche, Statistiques (haut) ; Export, Paramètres (bas).
Chaque section vide affiche un état vide soigné (icône, message, action).

## 3. Palette de commandes (Ctrl+K / Ctrl+P)

```
┌──────────────────────────────────────┐
│ ⌕  Tapez une commande…               │
├──────────────────────────────────────┤
│ Aller au Cartable                    │
│ Aller au Monde                       │
│ Basculer le thème                    │
│ Afficher/masquer l'inspecteur        │
└──────────────────────────────────────┘
```

## 4. Navigation (Mermaid)

```mermaid
flowchart LR
  Accueil -->|Entrer| Espace
  Espace --> Cartable
  Espace --> Monde
  Espace --> Recherche
  Espace --> Statistiques
  Espace --> Export
  Espace --> Parametres
  Espace -->|Fermer le projet| Accueil
```

## 5. Éditeur de scène (phase 3)

Action principale : **écrire**. Le curseur est dans le texte dès l'ouverture d'une scène.

```
┌────┬──────────────┬─────────────────────────────────────────┬──────────────────┐
│ 📓 │ PLAN         │ Cartable                      Ctrl+K [▣]│ INSPECTEUR       │
│ 🌍 │ ＋Chapitre   │ ┌─────────────────────────────────────┐ │ OBJECTIFS        │
│ 🔎 │ ＋Scène      │ │↶ ↷ │Paragraphe▾│ B I U │ ❝ • 1. ⁂ │ ⚙│ │ Cette scène      │
│ 📊 │ ▸ Chapitre 1 │ └─────────────────────────────────────┘ │ [ 300      ]     │
│    │   Scène 1 26 │       Scène 1  (titre modifiable)       │ ▬▬░░░░  26 / 300 │
│    │              │       ─────────────────────────         │ Cette séance     │
│    │              │       Il pleuvait sur Aval…             │ [ Aucun    ]     │
│    │              │       — Entrez, dit-elle.               │ Aujourd'hui      │
│    │              │            *   *   *                    │ [ 500      ]     │
│    │              │       Le lendemain, le brouillard…      │ ▬░░░░░  26 / 500 │
│    │              ├─────────────────────────────────────────┤ Le projet        │
│    │              │ 26 mots · 160 car. · 134 sans esp. · ≈1 min│ [ Aucun    ]     │
├────┴──────────────┴─────────────────────────────────────────┴──────────────────┤
│ Projet · Enregistré · Scène 26/300 ▬░░  Jour 26/500 ▬░░ · 26 mots              │
└────────────────────────────────────────────────────────────────────────────────┘
```

Panneau « Affichage » (bouton ⚙ de la barre d'outils, se ferme avec Échap) :

```
┌ Affichage de l'éditeur ───────────┐
│ Police            [Literata ▾]    │
│ Taille du texte   ──●────  18 px  │
│ Interligne        ───●───  1,70   │
│ Largeur colonne   ───●───  70 car.│
│ Retrait paragraphe ●──────  0 em  │
│ ☑ Typographie française           │
│ [Rétablir l'affichage par défaut] │
└───────────────────────────────────┘
```

## 6. Cartable (phase 4)

Sélecteur de mode dans l'en-tête : **Écrire · Cartes · Plan · Manuscrit**. Le plan (à gauche) et l'inspecteur (à droite) restent identiques ; seule la zone centrale change.

```
┌────┬─────────────────┬──────────────────────────────────────────────┬──────────────────┐
│ 📓 │ PLAN            │ Cartable   [Écrire|Cartes|Plan|Manuscrit] [▣]│ INSPECTEUR       │
│ 🌍 │ ＋Partie ＋Chap. │ Manuscrit › Partie 1 › Chapitre 1            │ ▾ FICHE          │
│ 🔎 │ ＋Scène         │ [Filtrer…][Types▾][Statuts▾][PDV▾][Effacer]  │ Statut [Idée ▾]  │
│ 📊 │ ▾ ▤ Partie 1 20 │ ┌─────────────┐ ┌─────────────┐              │ Étiquettes (…)   │
│    │  ▾ ▭ Chap. 1 18 │ │▤ Scène 1  ⋯ │ │▤ Scène 2  ⋯ │              │ PDV / Lieu / Date│
│    │   ▤ ● Scène 1 10│ │ synopsis…   │ │ synopsis…   │              │ Synopsis, Notes  │
│    │   ▤ ● Scène 2  8│ │ ● Premier jet│ │ ● Idée      │              │ ▾ OBJECTIFS      │
│    │  ▸ ▭ Chap. 2  2 │ └─────────────┘ └─────────────┘              │ ▾ INSTANTANÉS    │
│    │ ─────────────── │                                              │ [Prendre…]       │
│    │ 🗑 Corbeille (1) │                                              │ • Avant réécrit. │
└────┴─────────────────┴──────────────────────────────────────────────┴──────────────────┘
```

- **Plan** : ▾/▸ replier, glisser-déposer (trait d'insertion avant/après, cadre « dedans »), `Alt+↑↓←→` au clavier, clic droit ou « ⋯ » pour le menu (Renommer, Dupliquer, Monter/Descendre, Indenter/Sortir, Fusionner, Scinder, Statut, Corbeille).
- **Cartes** : cartes du conteneur courant (fil d'Ariane cliquable), synopsis éditable, en-tête = poignée de déplacement.
- **Plan (tableau)** : colonnes Titre · Statut · Mots · Objectif · Étiquettes · PDV · Lieu · Date · Synopsis ; filtres et « Regrouper par » (statut, étiquette, point de vue, lieu).
- **Manuscrit** : tout le texte en lecture, titres de parties/chapitres, séparateurs de scène, « Modifier » par scène.
- **Comparaison d'instantané** (fenêtre) : paragraphes ajoutés en vert, retirés en rouge barré, mots modifiés surlignés ; « Restaurer cette version ».

## 7. Monde (phase 6)

Même mise en page que le Cartable : liste à gauche, fiche au centre, inspecteur « Apparitions » à droite. Action principale : **créer une fiche** (nom + catégorie, Entrée).

```
┌────┬─────────────────────┬───────────────────────────────────────────┬──────────────────┐
│ 📓 │ FICHES DU MONDE     │ Monde                            Ctrl+K [▣]│ INSPECTEUR       │
│ 🌍 │ [Nom de la fiche  ] │  ┌────────┐  ● PERSONNAGE      [🗑 Corbeille]│ ▾ APPARITIONS    │
│ 🔎 │ [Personnage ▾] [＋] │  │        │  Nom  [Aldéran de Brume      ] │ 3 scènes         │
│ 📊 │ 🔍 [Rechercher…   ] │  │ image  │  Rôle [Protagoniste          ] │ Scène 1          │
│    │ (Tous)(Personnages) │  │        │  Surnoms (le comte ✕) [＋     ] │  Chapitre 1      │
│    │ (Lieux)(Objets)(＋) │  └────────┘  ☑ Repérer le nom dans le texte │  1 lien @ · 2 m. │
│    │ ● PERSONNAGES 2  ✎  │  [Choisir]                                  │ Scène 4          │
│    │  ▌Aldéran… Protag 3 │  Informations ─────────────────────────────  │  Chapitre 2      │
│    │   Maëlle          1 │  Âge  [41 ans                              ] │  3 mentions      │
│    │ ● LIEUX 2        ✎  │  Description ──────────────────────────────  │                  │
│    │   Aval              │  Physique [ … ]   Description générale [ … ] │                  │
│    │    Port-Brume     1 │  Psychologie ──────────────────────────────  │                  │
│    │ ● OBJETS 1       ✎  │  Traits · Qualités · Défauts · Peurs · …     │                  │
│    │   L'épée de Brume   │  Questionnaire ───── [⚙ Gérer les questions] │                  │
│    │ ▸ 🗑 Corbeille (1)   │  Comment s'est passée son enfance ? [ … ]    │                  │
│    │                     │  Champs personnalisés · Chronologie           │                  │
│    │                     │  Relations ─ → Maëlle [frère de] ✕ [Relier…] │                  │
│    │                     │  Notes                                        │                  │
└────┴─────────────────────┴───────────────────────────────────────────┴──────────────────┘
```

- **Liste** : groupes par catégorie (✎ = modifier la catégorie, son questionnaire, la supprimer si vide) ; les lieux fils sont indentés sous leur lieu englobant ; le nombre à droite est le nombre de scènes. La recherche aplatit la liste. « Corbeille » : restaurer ou supprimer définitivement (confirmation).
- **Fiche** : enregistrement automatique ; les groupes de champs dépendent de la catégorie (personnage : informations, description, psychologie ; lieu : description + « Fait partie de » ; objet : description, propriétaire, historique).

Menu `@` dans l'éditeur (le focus reste dans le texte) :

```
   Le vent se levait sur Port-Brume. @Ald
                                     ┌──────────────────────────────────┐
                                     │ ● Aldéran de Brume    Personnage │
                                     │ ● Port-Aldéran            Lieu   │
                                     │ ↑↓ choisir · Entrée relier · Échap│
                                     └──────────────────────────────────┘
   → « Aldéran de Brume » est lié (fond doux) ; Ctrl+clic ouvre la fiche.
```

Inspecteur du Cartable, section « Dans cette scène » : une ligne par fiche repérée (● nom, « 1 lien @ · 2 mentions », ✕ pour une présence indiquée à la main) et « Indiquer une fiche présente… ».

## 8. Recherche (phase 7)

Même mise en page : liste à gauche, document au centre, inspecteur à droite. Action principale : **ajouter un document** (note, lien, citation, fichiers).

```
┌────┬─────────────────────┬──────────────────────────────────────────┬──────────────────┐
│ 📓 │ DOCUMENTS DE RECH.  │ Recherche                       Ctrl+K [▣]│ INSPECTEUR       │
│ 🌍 │ [Note ][Lien web  ] │ ┌ 2 documents ajoutés.                  ✕ ┐│ ▾ CLASSEMENT     │
│ 🔎 │ [Citation][Fichiers…]│ └─────────────────────────────────────────┘│ Dossier [Histoire▾]│
│ 📊 │ 🔍 [Rechercher…   ] │ 📄 PDF            [À côté de l'éditeur][🗑] │ Étiquettes  Gérer│
│    │ Dossiers     Gérer  │ Titre  [Traité des machines de guerre     ] │ (Moyen Âge)      │
│    │ (Tous 5)(Sans 2)    │ Description [                             ] │ ▾ LIENS          │
│    │ (Histoire 3)        │ ‹ [ 1 ] / 12 ›  │ − 100 % +                │ Scène  Siège ✕   │
│    │ [Tous les types ▾]  │ ┌──────────────────────────────────────┐   │ Fiche  Aldéran ✕ │
│    │ [Modifiés récemment▾]│ │                                      │   │ [Lier à une…  ▾] │
│    │ 📄 Traité…  .pdf    │ │          (page du PDF,               │   │ ▾ FICHIER        │
│    │ 🖼 Carte    carte.png│ │           texte sélectionnable)      │   │ Nom · Taille     │
│    │ 🔗 Article exemple.fr│ │                                      │   │ [Afficher dans le│
│    │ ❝ Sur la guerre     │ └──────────────────────────────────────┘   │  dossier]        │
│    │ 📝 Armes de siège   │ ▸ Notes sur ce document                    │ ▸ DATES          │
│    │ ▸ 🗑 Corbeille (1)   │                                            │                  │
└────┴─────────────────────┴──────────────────────────────────────────┴──────────────────┘
```

- **Liste** : icône par type, titre, seconde ligne (domaine, source, nom du fichier, début du texte). Les pastilles de dossier sont des cibles de dépôt (glisser un document dessus). Des fichiers déposés sur la liste ou sur la zone centrale (cadre pointillé) sont importés dans le dossier affiché.
- **Document** : note = grand champ de texte ; adresse = champ d'adresse (enregistré à la sortie du champ, message si invalide) + « Ouvrir » + extrait ; citation = texte, source, adresse ; fichier = légende, visionneuse (image : − + Ajuster 100 % ; PDF : pages, zoom ; texte / Markdown / Word : aperçu), notes repliables.

Panneau de référence (Cartable, mode « Écrire », bouton **Références**) — l'éditeur garde sa place et son curseur :

```
┌─────────────────────────────────────────┬───────────────────────────────────┐
│ ↶ ↷ │Paragraphe▾│ B I U │ ❝ • 1. ⁂      │ 📝 [Armes de siège        ▾] ↗  ✕ │
│       Scène 1                           │ ─ Liés à cette scène ──────────── │
│       ─────────────────────────         │ Le trébuchet lance un projectile  │
│       Les assiégeants hésitaient…       │ de 90 kg à plus de 200 mètres.    │
│                                         │                                   │
├─────────────────────────────────────────┴───────────────────────────────────┤
│ 7 mots · 48 car.                                                            │
└─────────────────────────────────────────────────────────────────────────────┘
```

Inspecteur du Cartable (scène) et du Monde (fiche), section « Documents de recherche » : titre (ouvre la Recherche), icône « à côté de l'éditeur », ✕ retirer le lien, « Lier un document… ».

## 9. Recherche avancée (phase 8, `Ctrl+Maj+F`)

Volet non modal à droite : l'éditeur reste utilisable à gauche.

```
┌────┬─────────────┬─────────────────────────────────────────┬────────────────────────┐
│    │ Plan        │  Scène 1                                │ RECHERCHE            ✕ │
│    │ ▾ Chapitre 1│  La forêt dort sous la lune. Une Forêt  │ [ forêt        ][Aa][ab][.*][é]│
│    │   Scène 1 ◀ │  sombre, la ░foret░ profonde.           │ ☑ Texte ☑ Plan ☑ Monde ☑ Docs │
│    │             │  Le chevalier traverse la forêt…        │ ▸ Filtres   ⇄ Remplacer  🔖 Enreg.│
│    │             │                                         │ ┌ Remplacer par ───────┐│
│    │             │                                         │ │ [ bois             ] ││
│    │             │                                         │ │ [Remplacer 4 occurr.]││
│    │             │                                         │ └──────────────────────┘│
│    │             │                                         │ 4 occurrences dans 1 él.│
│    │             │                                         │ ☑ 📄 Scène 1          4 │
│    │             │                                         │   Chapitre 1            │
│    │             │                                         │   ☑ Texte               │
│    │             │                                         │   La ~~forêt~~bois dort…│
└────┴─────────────┴─────────────────────────────────────────┴────────────────────────┘
```

- **Champ + 4 bascules** : casse, mot entier, expression régulière, respecter les accents. Zones (Texte / Plan / Monde / Documents) en cases à cocher.
- **Filtres** (repliés par défaut, compteur sur le bouton) : statut, étiquettes, point de vue, lieu, dates, portion, fiche présente, éléments exclus ; l'œil barré d'un résultat exclut l'élément.
- **Remplacer** : champ, aperçu en ligne (~~ancien~~ nouveau), cases par occurrence et par élément, bouton avec le nombre exact → confirmation → avis avec « Annuler » ; liste des remplacements récents.
- **Résultats** : groupes (scène, fiche, document) avec décompte, chemin, champ, extrait surligné ; le clic ouvre et sélectionne ; la ligne courante est marquée (`F3` pour la suivante).

## 10. Mode sans distraction (phase 9, `F11`)

Plein écran : seul le texte reste. Au repos :

```
┌──────────────────────────────────────────────────────────────────────────┐
│                                                                          │
│                                                                          │
│              Il pleut. Elle sort.  Le vent se lève sur la lande,         │  ← ligne courante
│              ░░░░░░░░░░░░░░░░░░░░  et personne ne l'attend.              │    (≈ 45 % de la hauteur,
│                                                                          │     autres phrases estompées)
│                                                                          │
│                                                           189 mots  Séance 120 / 500
│▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░│  ← trait de progression de la séance
└──────────────────────────────────────────────────────────────────────────┘
```

Au mouvement de la souris (disparaît à la frappe ou après 2,5 s) :

```
          ┌─────────────────────────────────────────────────────────┐
          │ Scène 1   [⌖ machine à écrire] [◎ focus] [☼ thème] [⚙] │ [⤡ quitter]
          └─────────────────────────────────────────────────────────┘
                                                        ┌ Mode sans distraction ───────┐
                                                        │ ☑ Mode machine à écrire      │
                                                        │ Focus        [Phrase       ▾]│
                                                        │ Police       [Literata     ▾]│
                                                        │ Taille       ──●────── 18 px │
                                                        │ Largeur      ───●───── 70 car│
                                                        │ Thème        [Système      ▾]│
                                                        │ Fond         [Celui du thème▾]│
                                                        │ Obj. séance  [ 500          ]│
                                                        │ ☑ Compteur  ☐ Sons  ☑ Plein écran│
                                                        │ [Rétablir les réglages du mode]│
                                                        └──────────────────────────────┘
```

- **Entrer** : `F11`, bouton ⤢ de l'en-tête du Cartable, ou palette. **Sortir** : `Échap`, `F11`, bouton ⤡.
- **Focus** : bouton ◎ = Aucun → Phrase → Paragraphe ; le reste du texte est estompé (32 % / 38 %).
- **Fonds** : celui du thème, Sépia (clair), Ardoise (sombre).
- Un échec d'enregistrement s'affiche en bas, au centre, même barre masquée.

## 11. Statistiques (phase 10)

Trois vues, choisies dans le panneau de gauche ; une **seule ligne de filtres** au-dessus des graphiques, qui valent pour tout ce qui est dessous.

```
┌────┬──────────────┬───────────────────────────────────────────────────────────────────┐
│ ▤  │ Indicateurs  │ Statistiques                                         Ctrl+K  ▢    │
│ ◍  │              ├───────────────────────────────────────────────────────────────────┤
│ ⌕  │ ● Écriture   │ Période [7 j][30 j][Année][Tout][Perso ▾]  Unité [Mots|Signes]  [Exporter ▾]
│ ▥  │ ○ Plan       ├───────────────────────────────────────────────────────────────────┤
│    │ ○ Texte      │ ┌ Objectif ─────────────────────────────────────────────────────┐ │
│    │              │ │ 41 200 / 80 000 mots      ▓▓▓▓▓▓░░░░░░░  51 %                 │ │
│    │              │ │ Fin estimée : 14 mars 2027 (≈ 220 mots/j)  · Date limite [31/12/2026] ✕│
│    │              │ │ ⚠ En retard : il faudrait 430 mots/j pour finir à temps        │ │
│    │              │ └───────────────────────────────────────────────────────────────┘ │
│    │              │  Aujourd'hui   Série en cours   Moyenne / jour   Meilleur jour    │
│    │              │  412 / 500     6 jours          318 (sem. 2 226)  1 540 · 3 oct.   │
│    │              │                (record : 21)    (mois 9 680)                      │
│    │              │ ┌ Écrit par jour ───────────────────────── [Graphique|Tableau] ─┐ │
│    │              │ │ ▂▅▇▃ ▁▆█▄  ▂▃▅▇▅  (barres ; ── ligne = objectif quotidien)     │ │
│    │              │ └───────────────────────────────────────────────────────────────┘ │
│    │              │ ┌ Cumul ────────────────────────────────── [Graphique|Tableau] ─┐ │
│    │              │ │          ╭────── courbe cumulée, repère au survol            │ │
│    │              │ └───────────────────────────────────────────────────────────────┘ │
│    │              │ ┌ Régularité ─────────────────────────────────────────────────┐   │
│    │              │ │ lun ▢▢▣▣▢▣▢▢▣▣▣▢ …  (une colonne par semaine, 5 niveaux)       │ │
│    │              │ │                                   Moins ▢▢▢▢▢ Plus            │ │
│    │              │ └───────────────────────────────────────────────────────────────┘ │
│    │              │ ┌ Séances ───────────────────────────────────────────────────────┐ │
│    │              │ │ 14 séances · 9 h 20 · 760 mots/h                                │ │
│    │              │ │ 9 nov. 09:02 · 42 min · +610 mots · 870 mots/h  …               │ │
└────┴──────────────┴───────────────────────────────────────────────────────────────────┘
```

- **Barres** : au jour (≤ 3 mois), à la semaine (≤ 13 mois), au mois au-delà. Un jour de coupes (net négatif) descend sous la ligne de base, en gris ; le survol donne ajoutés / supprimés / net. Une ligne pleine marque l'objectif quotidien (barres au jour seulement).
- **Cumul** : somme de l'écrit net sur la période ; un repère vertical suit le pointeur.
- **Calendrier** : semaines du lundi au dimanche, au moins 12 et au plus 53 semaines ; niveaux = quartiles des jours écrits ; les jours avant la période sont estompés.
- **Chaque graphique a son tableau** (bascule « Graphique | Tableau ») : toute valeur lisible sans survol.
- **Estimation** : rythme des 30 derniers jours (moins si l'historique est plus court). Sans objectif : invitation à en définir un (champs sur place). Sans rythme : « pas assez d'écriture récente ».

**Vue Plan** :

```
│ ┌ Répartition par statut (mots, scènes) ────────────────────────────────────────────┐ │
│ │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░▒▒▒▒▒▒▒▒                                       │ │
│ │ ■ Premier jet 18 400 mots (12 sc.)  ■ Révisé 9 200 (6)  ■ Sans statut 2 000 (3)     │ │
│ └─────────────────────────────────────────────────────────────────────────────────────┘ │
│  Élément                          Mots    Part   ▓ barre  Objectif   Statut             │
│  ▾ Chapitre 1                    6 200   15 %   ▓▓▓▓▓▓   6 200/8 000                    │
│      Scène 1                     2 100    5 %   ▓▓                  ● Révisé            │
```

**Vue Texte** :

```
│ Périmètre [Tout le manuscrit ▾]        ☐ Afficher les répétitions                        │
│  41 200 mots · 233 100 signes (190 400 sans espaces) · 2 810 phrases · 960 paragraphes   │
│  Phrase moyenne 14,7 mots · plus longue 71 · vocabulaire 19 % · lecture ≈ 3 h            │
│ ┌ Mots les plus fréquents ─────────────┐ ┌ Répétitions (si cochée) ─────────────────────┐│
│ │ chevalier ▓▓▓▓▓▓▓▓ 214               │ │ Échos : « silence » (9 rapprochements, 31×)  ││
│ │ forêt     ▓▓▓▓▓▓ 160                 │ │ Expressions : « au bout du » 7×               ││
```

- **Exporter** : journal quotidien, séances, plan (CSV à `;`, UTF-8 avec BOM, ouvert directement par Excel / LibreOffice en français).

## 12. Export (phase 11)

Le panneau de gauche liste les **modèles** (cinq intégrés, puis les vôtres) et la **sauvegarde complète** du projet. La zone centrale a une barre **Format / Mode**, les **réglages** à gauche et l'**aperçu** à droite ; l'inspecteur n'est pas affiché dans cette section (la place va à l'aperçu).

```
┌────┬──────────────────┬────────────────────────────────────────────────────────────────┐
│ ▤  │ MODÈLES          │ Export                                           ⌕   Ctrl+K     │
│ ◍  │ ● Manuscrit std  ├────────────────────────────────────────────────────────────────┤
│ ⌕  │   Word, double…  │ Format [PDF][EPUB][Word][Texte][Markdown][HTML]  Mode [Brouillon|Final]
│ ▥  │ ○ Livre numérique│ Final : mise en page soignée (titre, sommaire, numéros, …)      │
│    │ ○ Livre imprimé  ├──────────────────────────┬─────────────────────────────────────┤
│    │ ○ Relecture      │ ▾ Périmètre              │ Aperçu             41 200 mots · 12 sc.│
│    │ ○ Texte brut     │   ◉ Tout le manuscrit    │ ┌─────────────────────────────────┐ │
│    │ ○ Mon livre   🗑 │   ○ Une sélection        │ │  feuille à l'échelle (A4/A5…)   │ │
│    │ [Enregistrer ces │   (arbre à cases : ☑ ch. │ │        Le Phare                 │ │
│    │  réglages…]      │    ▣ partiel, ☑ scènes)  │ │       par M. Auteur             │ │
│    │                  │   Statuts : ☐ Idée ☐ …   │ │  ───────────────────────────    │ │
│    │ SAUVEGARDE       │ ▾ Contenu                │ │        Chapitre 1               │ │
│    │ COMPLÈTE         │   ☑ Page de titre        │ │  Il dit : « Bonjour » !         │ │
│    │ Une archive ZIP… │   ☐ Table des matières   │ └─────────────────────────────────┘ │
│    │ [Créer une       │   (brouillon : ☐ synopsis│  L'aperçu ne montre que le début…   │
│    │  archive ZIP…]   │    ☐ notes ☐ statut …)   ├─────────────────────────────────────┤
│    │                  │ ▾ Mise en page           │                                     │
│    │                  │ ▾ Couverture [vignette]  │                                     │
├────┴──────────────────┴──────────────────────────┴─────────────────────────────────────┤
│ Exporté : 12 scènes, 41 200 mots (212 Ko). [Afficher dans le dossier]  [⬇ Exporter en PDF…]
└────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Modèles** : un modèle retient format, mode, contenu et mise en page, **jamais le périmètre** (il dépend de la sélection du moment). Celui qui correspond exactement aux réglages courants est surligné ; modifier un réglage retire le surlignage. « Enregistrer ces réglages… » ouvre une boîte avec un nom (un nom déjà pris remplace ce modèle, la boîte le dit) ; la corbeille d'un modèle personnel demande confirmation.
- **Brouillon** : mise en forme **simple et fixe** (seule la taille de page reste) ; options de relecture : synopsis, notes, statut, numéros et titres de scène, filigrane « BROUILLON ». **Final** : réglages de mise en page, **jamais** de notes ni de synopsis.
- **Réglages selon le format** : PDF et Word = tout (police, taille, interligne, justification, retrait, format de page, marges, numéros de page, en-tête, titre des chapitres, nouvelle page par chapitre, séparateur de scènes, typographie) ; HTML et EPUB = ni page ni marges ; TXT et Markdown = titre des chapitres, séparateur, typographie. Un réglage sans effet n'est pas affiché.
- **Périmètre** : « Tout le manuscrit », ou « Une sélection » (arbre à cases à trois états ; « élément ouvert dans le Cartable » en un clic) ; **statuts** à exporter (aucun coché = tous ; un chapitre sans statut prend celui de sa partie, une scène celui de son chapitre).
- **Aperçu** : le document réel, composé par le processus principal, dans un cadre **sans aucun droit** (`sandbox=""`) ; mis à l'échelle pour tenir dans la colonne ; relu 350 ms après le dernier changement ; limité aux 40 premières scènes (le décompte en haut est celui du livre entier). Rien à exporter : message et bouton grisé.

## 13. Paramètres (phase 12a, `Ctrl+,`)

Le panneau de gauche liste les **huit catégories** (la huitième, « Assistant IA », est décrite au §15) ; la zone centrale affiche une carte par catégorie (l'inspecteur n'est pas affiché). Chaque ligne : étiquette et aide à gauche, contrôle à droite.

```
┌────┬──────────────────┬────────────────────────────────────────────────────────────────┐
│ ▤  │ CATÉGORIES       │ Paramètres                                       ⌕   Ctrl+K     │
│ ◍  │ ◐ Apparence      ├────────────────────────────────────────────────────────────────┤
│ ⌕  │ ✎ Éditeur        │ ┌─ Raccourcis clavier ────────────────────────────────────────┐│
│ ▥  │ ⤢ Sans distract. │ │ Ajoutez, retirez ou rétablissez les touches de chaque action.││
│    │ ✓ Correction     │ │ ┌ Ctrl+K est déjà utilisé par « Ouvrir la palette… ».      ┐││
│    │ ▭ Sauvegardes    │ │ │            [Le reprendre]  [Annuler]                     │││
│    │ ⌨ Raccourcis     │ │ └──────────────────────────────────────────────────────────┘││
│    │ ⓘ À propos       │ │ Ouvrir la palette de commandes     [Ctrl+K ×] [Ctrl+P ×]  + ││
│    │                  │ │ Aller à : Monde                    [Alt+M ×]              + ↺ ││
│    │                  │ │ Basculer le thème                  Aucun raccourci          + ││
│    │                  │ │ …                                                            ││
│    │                  │ │ [Rétablir tous les raccourcis]                               ││
│    │                  │ └──────────────────────────────────────────────────────────────┘│
└────┴──────────────────┴────────────────────────────────────────────────────────────────┘
```

- **Sauvegardes** : deux cartes — « Sauvegarde automatique » (fréquence, copies récentes, une copie par jour pendant N jours ; réglages de l'application) et « Ce projet » (dernière copie et nombre, **Sauvegarder maintenant**, **Ouvrir le dossier**, **Vérifier** l'intégrité avec résultat annoncé dans une zone `role="status"`).
- **Raccourcis** : « + » démarre l'enregistrement (« Appuyez sur la combinaison… », `Échap` annule) ; « × » retire une combinaison ; « ↺ » rétablit l'action ; trois combinaisons au plus par action ; un conflit ou une combinaison refusée est expliqué sur la ligne.
- **À propos** : version, système, licence (texte et bouton « Ouvrir les licences »), « Tout rétablir » (confirmation ; thème, éditeur, mode sans distraction et raccourcis ; jamais les projets).

## 14. Import d'un manuscrit (phase 12b, bouton « Importer » du plan du Cartable)

Boîte modale large (réglages à gauche, aperçu à droite ; en dessous de 760 px, l'un sous l'autre). Rien n'est écrit avant « Importer ».

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ Importer un manuscrit                                                         ✕  │
│ roman.docx — document Word                                                       │
├───────────────────────────────────┬──────────────────────────────────────────────┤
│ Les chapitres commencent aux      │ Ce qui sera créé                             │
│ [Titres de niveau 2 (30) — « … » ▾]│ ┌──────────────────────────────────────────┐ │
│ Les titres de niveau supérieur    │ │ ☑ ▤ Livre I                              │ │
│ deviennent des parties…           │ │   ☑ ▤ Le départ                          │ │
│ ☑ Une nouvelle scène à chaque     │ │     ☑ ▭ Scène 1             1 204 mots   │ │
│   séparateur (* * *)              │ │       Il pleuvait ce matin-là…           │ │
│ ☐ Une nouvelle scène à chaque     │ │     ☐ ▭ Scène 2               860 mots   │ │
│   intertitre                      │ │ ☑ ▤ Livre II …                           │ │
│ ☐ Typographie française           │ └──────────────────────────────────────────┘ │
│ Ajouter dans [À la fin du manuscrit ▾]│ ⚠ 3 images ignorées · 2 notes de bas de page │
│ Rien d'existant n'est modifié…    │                                              │
├───────────────────────────────────┴──────────────────────────────────────────────┤
│ 2 parties · 30 chapitres · 61 scènes · 96 410 mots        [Annuler]  [Importer]  │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- Les réglages **sans effet ne sont pas affichés** (pas de séparateur dans le document : pas de case « séparateur » ; pas d'intertitre sous les chapitres : pas de case « intertitre » ; « Ajouter dans » seulement si l'import ne crée pas de parties et que le projet en a). Un élément écarté (case décochée) est barré ; ses scènes sont grisées et ne se rétablissent pas seules.
- `Échap` ou ✕ : abandon (rien n'est écrit). Pendant l'import : bouton « Import en cours… », boîte non fermable. Une erreur s'affiche dans la boîte (bandeau rouge) sans la fermer.
- **Accueil** : à côté de « Ouvrir un projet… », « Restaurer une archive… » (deux boîtes natives : l'archive ZIP, puis le dossier où créer le projet).

## 15. Assistant IA (phase 13a)

**Paramètres › Assistant IA** (catégorie ajoutée entre « Correction » et « Sauvegardes ») et **fenêtre de conversation** (bouton ✦ de l'en-tête, visible seulement quand l'IA est prête ; ou palette « Assistant d'écriture (IA)… », qui mène aux réglages si elle n'est pas prête).

```
Paramètres › Assistant IA
┌─ Assistant d'écriture (IA) ──────────────────────────────────────────────────────┐
│ Facultatif et désactivé par défaut. L'assistant n'envoie jamais votre manuscrit… │
│ Activer l'assistant IA                                                      [☑]  │
│ Assistant IA dans ce projet                                                 [☑]  │
│ Fournisseur                                   [OpenRouter (en ligne, clé d'API) ▾]│
│ J'accepte que mes messages soient envoyés à openrouter.ai                   [☐]  │
│   Ce que vous écrivez… quittera cet ordinateur… changer de fournisseur retire…   │
│ Clé d'API OpenRouter                    [••••••••••] [Enregistrer] [Supprimer]   │
│ Clé enregistrée, chiffrée par le trousseau du système.                           │
│ Modèle                      [mistralai/mistral-small ▾] [Charger la liste]       │
│ 475 modèles trouvés.                                                             │
│ État : Prêt : OpenRouter · mistralai/mistral-small.                              │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- Désactivée : seul l'interrupteur s'affiche. **Ollama** : adresse (par défaut `http://127.0.0.1:11434`), modèle, **Détecter les modèles** ; pas de consentement ni de clé tant que l'adresse est cette machine.
- Le champ de clé est **en écriture seule** (jamais relu) ; sans trousseau système, un avertissement explique que la clé reste en mémoire pour la session.
- L'**état** (zone `role="status"`) dit ce qui manque : désactivé, coupé pour ce projet, accord requis, ou modèle / clé à configurer.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Assistant d'écriture                                                      ✕ │
│ ┌ OpenRouter · mistralai/mistral-small — vos messages sont envoyés à       ┐ │
│ └ openrouter.ai.   (bordure d'accent si distant ; « sur cet ordinateur,    ┘ │
│   rien n'est envoyé sur Internet » si local)                                 │
│ Seul ce que vous écrivez ici est transmis : le manuscrit n'est pas joint.    │
│ ┌ Conversation (role="log", aria-live) ───────────────────────────────────┐  │
│ │                                    ┌ Vous ─────────────────────────────┐ │  │
│ │                                    │ Un nom de ville brumeuse ?        │ │  │
│ │ ┌ Assistant                 [Copier] ┐                                  │ │  │
│ │ │ Havrebrume…                       │                                  │ │  │
│ └─┴───────────────────────────────────┴──────────────────────────────────┘  │
│ Votre message à l'assistant                                                  │
│ [ zone de texte — Ctrl+Entrée pour envoyer                               ]   │
│                              [Nouvelle conversation]  [Envoyer | Arrêter]    │
└──────────────────────────────────────────────────────────────────────────────┘
```

- Le focus reste dans la zone de texte après « Envoyer », « Arrêter » ou « Nouvelle conversation » (le bouton cliqué change ou se désactive) : `Échap` ferme toujours la fenêtre.
- Fermer la fenêtre n'interrompt pas la réponse en cours ; « Arrêter » l'interrompt (la partie reçue reste, marquée « réponse interrompue »).

## 16. Aide à l'écriture dans l'éditeur (phase 13b)

Deux boutons (**Reformuler la sélection** ✦, désactivé sans sélection, et **Aider à décrire** 🪶) apparaissent dans la barre d'outils de l'éditeur **quand l'IA est prête** ; mêmes actions par la palette (`Ctrl+K`) et les raccourcis `Alt+Maj+R` / `Alt+Maj+D` (personnalisables dans Paramètres › Raccourcis).

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Reformuler la sélection                                                   ✕ │
│ ┌ Ollama · gemma3:12b — sur cet ordinateur, rien n'est envoyé sur Internet. ┐ │
│ Seuls le texte ci-dessous et votre consigne sont envoyés… rien n'est modifié │
│ sans votre accord.                                                           │
│ Passage envoyé à l'assistant                                                 │
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ Il fait nuit sur la gare.      (lecture seule ; modifiable pour décrire) │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
│ 25 / 12 000 caractères                                                       │
│ Consigne (facultatif)  [ plus sombre                                      ]  │
│                                                   [ Proposer | Arrêter ]     │
│ ┌ Proposition ─────────────────────────────────────────────────────────────┐ │
│ │ La nuit écrase la gare.                                                  │ │
│ │ Proposition prête. Elle n'est appliquée que si vous le choisissez.       │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
│ [Remplacer la sélection] [Insérer après la sélection] [Copier] [Refuser…]    │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **« Aider à décrire »** : la zone du haut est **modifiable** et contient la sélection (ou reste vide : l'auteur écrit quelques notes) ; sans sélection, il n'y a pas « Remplacer », et « Insérer » devient **« Insérer au curseur »**.
- Les boutons d'application n'apparaissent **qu'une fois la réponse terminée** ; pendant l'écriture, seul « Arrêter » est proposé (la réponse arrive au fil de l'eau ; la zone d'état `role="status"` dit « L'assistant écrit… » puis « Proposition prête… »). « Autre proposition » refait la demande avec la consigne actuelle.
- `Échap` ou ✕ ferme la fenêtre **et interrompt** la réponse ; rien n'a été modifié. Après « Remplacer » ou « Insérer », `Ctrl+Z` rétablit le texte d'origine en un geste. Si le texte visé a changé entre-temps, un message l'explique et rien n'est appliqué.
