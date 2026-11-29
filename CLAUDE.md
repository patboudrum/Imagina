# IMAGINA – Instructions pour Claude Code

Studio d'écriture de romans et de nouvelles, en français. Application de bureau Electron (Windows 11 et Linux), 100 % locale et hors ligne ; l'IA est optionnelle (Ollama local ou OpenRouter).

## Par où commencer

Lire dans cet ordre : [`docs/PROGRESS.md`](docs/PROGRESS.md) (état et phases), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/DECISIONS.md`](docs/DECISIONS.md) (ADR), puis [`docs/WIREFRAMES.md`](docs/WIREFRAMES.md) si l'interface est concernée. Le [`README.md`](README.md) décrit l'installation et les commandes.

## Pile technique

Electron + electron-vite, React 19, TypeScript strict, SQLite via le module intégré `node:sqlite` (Node ≥ 24), Vitest (unitaires), Playwright (e2e Electron). Langue de l'interface, du code commenté, des commits et de la documentation : **français**.

## Commandes

```bash
npm run dev          # développement
npm run check        # typecheck + lint + tests unitaires : doit être vert avant tout commit
npm run format       # Prettier (sans point-virgule, guillemets simples, 100 colonnes)
npm run test:e2e     # build + Playwright
npm run pack         # empaquette sans installeur (dist/*-unpacked) ; npm run dist : installeur / paquets du système courant
```

Dans un terminal VS Code, `ELECTRON_RUN_AS_NODE` est défini et empêche Electron de démarrer ; les scripts `dev` et `start` le retirent (voir `scripts/run.mjs`). La suite Vitest peut être instable sous forte charge (voir `PROGRESS.md`) : relancer avant de conclure à une régression, et le signaler honnêtement.

## Déroulé d'une phase

- Chaque phase est **un seul commit**, nommé « Phase NN : … » (ex. « Phase 13b : IA dans l'éditeur … »).
- Une phase terminée reste **non commitée, « en attente de validation »**, jusqu'à ce que l'auteur l'ait essayée. À sa validation : mettre à jour `PROGRESS.md` (essais réels), puis commiter **avant** de commencer la suivante. Ne jamais mélanger deux phases dans un commit.
- Livrer avec `npm run check` vert, les tests e2e (`npm run build` puis `npx playwright test`) et les **docs à jour avec le code** : PROGRESS, ADR dans DECISIONS, ARCHITECTURE, WIREFRAMES, README. Les tests s'écrivent avec le code, pas après.
- Ne pas pousser vers un dépôt distant sans demande explicite de l'auteur.

## Licence et dépendances

IMAGINA **ne sera jamais payante** ; toute distribution se fera sous licence open source (la GPL v3 de Grammalecte est acceptable). Éviter les dépendances propriétaires ou incompatibles avec une licence libre (Antidote, API payantes, etc.).

## Code externe (Grammalecte)

Grammalecte JS 2.3.0 est **vendorisé** dans `vendor/grammalecte/` (origine, empreinte SHA-256 et licences : `vendor/grammalecte/SOURCE.md`), extrait de l'extension Firefox officielle faute de paquet npm. Il tourne dans un `worker_thread`. L'auteur a validé cette approche. Pour tout autre code téléchargé : le placer dans un dossier isolé et vide, ne jamais lancer d'interpréteur depuis ce dossier, et **s'arrêter pour demander** si une commande est bloquée plutôt que la contourner.

## Fins de ligne et plateformes

Le dépôt est en **LF** (`.gitattributes`). Le projet doit fonctionner sous Windows 11 comme sous Linux : pas de chemins en dur, utiliser `node:path`, ne pas supposer un shell POSIX dans les scripts npm (écrire les scripts en Node, comme `scripts/run.mjs`).

## Ollama pour tester l'IA

Le fournisseur par défaut est Ollama sur `127.0.0.1:11434`. Modèles utilisés pour les essais : `gemma3:12b` (rapide) et `mistral-small3.2:24b` (meilleur en correction et en dialogue), contexte de 16 384 jetons. Les modèles ne font pas partie du dépôt : `ollama pull` sur chaque machine. Si un serveur Ollama tourne déjà, ne pas le réinstaller.
