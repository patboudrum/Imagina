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
