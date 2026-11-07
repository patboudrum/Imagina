# IMAGINA – Wireframes (phases 1 et 3)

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
