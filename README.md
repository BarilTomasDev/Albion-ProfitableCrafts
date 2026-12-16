# Albion ProfitableCrafts

Calcul de rentabilité du craft pour Albion Online, publié en site statique sur GitHub Pages.

Le projet est en cours de construction. Les prix proviennent de l'Albion Online Data Project, les recettes des dumps `ao-data/ao-bin-dumps`.

## Prérequis

Node.js 24 ou plus récent.

## Commandes

```powershell
npm ci
npm run typecheck
npm test
npm run recipes
npm run probe -- --requests 100
```

- `npm run recipes` génère `data/recipes.json` à partir des dumps du jeu.
- `npm run probe` vérifie le client d'API en conditions réelles, en respectant les limites du service.
- `npm run names` génère `data/item-names.json` (noms des ingrédients).
- `npm run build:site` compile le moteur pour le navigateur et récupère les prix ; `npm run site` sert la page sur <http://localhost:4173>.
- La page `black-market.html` chiffre le craft revendu au Black Market ; ses réglages par défaut sont dans `data/black-market-config.json`.

## Documentation

Les notes de conception sont dans le dossier `vault/` (point d'entrée : `vault/index.md`).

Projet non affilié à Albion Online ni à Sandbox Interactive GmbH.
