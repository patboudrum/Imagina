# IMAGINA – Wireframes (Phase 1)

Maquettes textuelles des écrans de la phase 1. Elles servent de référence pour l'UI ; les contenus réels arrivent dans les phases suivantes.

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
