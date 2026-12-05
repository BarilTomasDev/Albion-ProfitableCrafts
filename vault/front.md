# Interface

Retour à [[index]]. Architecture générale : [[architecture]].

## État (2026-12-06) : le moteur tourne dans le navigateur

Dossier `site/`, sans framework : `index.html`, `styles.css`, `app.js` (modules du navigateur).

- **Données** : `site/data/snapshot.json`, produit par `npm run build:data` (`scripts/build-site-data.ts`) : recettes du périmètre, bonus de ville, prix de moins de 24 h et historique de 7 jours pour tous les items (574 items, environ 7 500 prix, 4 000 séries, 1,5 Mo avant compression, 6 requêtes à l'API). Format dans `src/site/snapshot.ts`. Non versionné.
- **Moteur** : `npm run build:engine` compile `src/calc` et les types nécessaires vers `site/engine/` (`tsconfig.site.json`, extensions réécrites en `.js`). Non versionné. Le navigateur exécute exactement le code testé : prix, calcul des routes, vérification de volume.
- **Paramètres modifiables dans la page** : Premium, bonus de qualité, âge maximal des prix, frais de station, bonus de production du jour, coût de transport par déplacement, crafts par voyage. Chaque changement relance le calcul sur les 72 000 combinaisons en 80 à 150 ms (mesuré).
- **Filtres** : recherche, catégorie, tier, déplacements, ville de vente. Une ligne par item (son meilleur itinéraire après filtres), tri par colonne, détail au clic (matériaux, prix par qualité, retour de ressources, frais, transport, volume).
- Essai local : `npm run build:site`, puis `npm run site` (<http://localhost:4173>).
- Les résultats de la page coïncident avec ceux du rapport en ligne de commande (mêmes profits sur les premières lignes ; sans Premium le profit baisse ; 5 000 de frais de station retirent exactement 5 000 par craft).

## Déploiement

Workflow `update-site.yml` : toutes les 30 minutes (minutes 7 et 37), à la demande, et à chaque push qui touche le site ou le code. Étapes : installation, compilation du moteur, récupération des données, publication sur Pages par artefact. Si la récupération échoue (limite de débit, API indisponible), le job s'arrête et le site garde ses dernières données. À faire côté dépôt, une fois : Réglages, Pages, source « GitHub Actions ». Le premier run depuis un runner GitHub sera la vraie validation de l'IP partagée ([[risks]] R4). Cron désactivé après 60 jours sans activité du dépôt ([[architecture]]).

## Ce qui manque

- Nom des matériaux (les identifiants s'affichent tels quels), icônes, version mobile à vérifier.
- Frais de station : un montant unique par craft, pas un montant par ville.
- Serveurs West et East en dernier ([[roadmap]]).
- Maquette dans l'outil de design du propriétaire : un écran de tableau, à valider ([[conventions]]).
