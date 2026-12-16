# Interface

Retour à [[index]]. Architecture générale : [[architecture]].

## État (2026-12-06) : le moteur tourne dans le navigateur

Dossier `site/`, sans framework : `index.html`, `styles.css`, `app.js` (modules du navigateur).

- **Données** : `site/data/snapshot.json`, produit par `npm run build:data` (`scripts/build-site-data.ts`) : recettes du périmètre, bonus de ville, prix de moins de 24 h et historique de 7 jours pour tous les items (574 items, environ 7 500 prix, 4 000 séries, 1,5 Mo avant compression, 6 requêtes à l'API). Format dans `src/site/snapshot.ts`. Non versionné.
- **Moteur** : `npm run build:engine` compile `src/calc` et les types nécessaires vers `site/engine/` (`tsconfig.site.json`, extensions réécrites en `.js`). Non versionné. Le navigateur exécute exactement le code testé : prix, calcul des routes, vérification de volume.
- **Mise en page (2026-12-06)** : barre du haut (nom, âge des prix en pastille verte ou orange, durée du calcul), panneau de réglages à gauche (recherche, groupes repliables), résumé de trois chiffres et tableau à droite. Sous 900 px le panneau devient un tiroir ouvert par le bouton « Réglages ». Palette sombre à accent bleu, couleurs de tier (T4 bleu, T5 rouge, T6 orange, T7 jaune, T8 blanc), inspirée de l'autre site du propriétaire.
- **Villes** : puces à cocher pour les villes d'achat, de craft et de vente (Black Market compris), et case « Éviter Caerleon » qui coche hors jeu Caerleon et le Black Market partout. Les villes choisies deviennent `buyCities`, `craftCities` et `sellCities` du moteur ; les puces sont conservées dans l'adresse.
- **Filtres ajoutés** : type (crafts ou raffinage), tiers à cocher, confiance A/B/C, mode de vente (ordre ou instantané), profit minimal par craft, marge minimale, crafts par jour minimaux, toutes les routes d'un item (400 lignes au plus), tri par liste déroulante, bouton de remise à zéro.
- **Paramètres modifiables dans la page** : Premium, bonus de qualité, âge maximal des prix, frais de station, bonus de production du jour, coût de transport par déplacement, crafts par voyage. Chaque changement relance le calcul sur les 72 000 combinaisons en 80 à 150 ms (mesuré).
- **Filtres** : recherche, catégorie, tier, déplacements, ville de vente. Une ligne par item (son meilleur itinéraire après filtres), tri par colonne, détail au clic (matériaux, prix par qualité, retour de ressources, frais, transport, volume).
- **Raffinage** : planches, barres de métal, cuir, tissu et pierre taillée (T4 à T8) apparaissent dans le tableau comme les autres items, sous les catégories « Raffinage : … » du filtre. Même calcul que le craft avec le bonus de raffinage de la ville ([[formulas]] §3bis). Le Focus n'est pas pris en compte. Réserve ❌ : le profit par jour d'un produit de raffinage est un plafond très large (les volumes de ces ressources sont énormes et le carnet d'ordres n'est pas modélisé).
- **Ingrédients à fabriquer** : liste dans les paramètres (tout acheter, ou 1 à 5 niveaux ; 5 par défaut). Le détail d'une ligne montre, sous un ingrédient fabriqué, la ville de craft, le retour et ses propres ingrédients en retrait. La colonne « Itinéraire » ajoute « fabrique à … » entre les achats et le craft final quand des ingrédients sont fabriqués ailleurs (champ `madeCities` de la route), et le CSV a une colonne pour ça. Les filtres de catégorie et de tier ne listent que ce que le tableau classe, pas les tiers 2 et 3 gardés pour les chaînes. Le snapshot embarque les recettes de raffinage de tous les tiers (T2 à T8) et leurs prix.
- **Noms des matériaux** : `data/item-names.json` (1 633 ingrédients, produit par `npm run names` à partir de `formatted/items.txt`, lancé aussi par `npm run recipes`) ; le snapshot n'embarque que ceux du périmètre.
- **Vue partageable** : paramètres, filtres et tri sont conservés dans l'adresse (`#premium=0&quality=max&cat=tools…`) ; seules les valeurs qui diffèrent du défaut y figurent.
- **Bandeau de retard** : s'affiche si les prix ont plus de 2 h (cycle de mise à jour en panne ou en retard).
- **Frais de station** : tarif par 100 nutrition général et par ville de craft (liste repliable), plus un montant fixe par craft. Valeurs d'item de `data/item-values.json` (`npm run recipes` le régénère, ou `node scripts/extract-values.ts`), recopiées par recette dans le snapshot ([[formulas]] §3).
- **Marge** : colonne et tri. Marge = profit par craft sur le prix prudent, divisé par ce que coûte un craft (matériaux après retour, frais, transport).
- **Export CSV** : bouton au-dessus du tableau, exporte les lignes affichées dans l'ordre courant ; séparateur point-virgule et marque d'ordre des octets, pour une ouverture directe dans un tableur français.
- **Actualiser les prix affichés** : bouton qui interroge l'API de prix directement depuis le navigateur pour les 40 premières lignes (items et matériaux, 1 à 2 requêtes), remplace leurs prix puis relance le calcul. Utile quand le cycle planifié a du retard. Constat mesuré : après actualisation, les prix de ces items restent parfois vieux de 24 h, car la source n'a reçu aucun envoi récent des joueurs ; la fraîcheur est limitée par la source, pas seulement par notre cycle.
- **Téléphone** : sous 700 px le tableau devient une liste de cartes (vérifié à 375 px, sans défilement horizontal de la page).
- Essai local : `npm run build:site`, puis `npm run site` (<http://localhost:4173>).
- Les résultats de la page coïncident avec ceux du rapport en ligne de commande (mêmes profits sur les premières lignes ; sans Premium le profit baisse ; 5 000 de frais de station retirent exactement 5 000 par craft).

## Page Black Market (2026-12-07)

Seconde page, `site/black-market.html`, reliée par la navigation de la barre du haut. Contrairement à la page Routes, elle demande ses prix à l'API depuis le navigateur ([[black-market]]). Les fonctions d'affichage communes sont dans `site/common.js`. Sous 480 px le logo laisse la place aux deux liens (vérifié à 375 px sur les deux pages).

## Déploiement

Workflow `update-site.yml` : toutes les 30 minutes (minutes 7 et 37), à la demande, et à chaque push qui touche le site ou le code. Étapes : installation, compilation du moteur, récupération des données, publication sur Pages par artefact. Si la récupération échoue (limite de débit, API indisponible), le job s'arrête et le site garde ses dernières données. **En ligne depuis le 2026-12-06** : <https://bariltomasdev.github.io/Albion-ProfitableCrafts/>. Source Pages réglée sur « GitHub Actions ». Premier run complet réussi : la récupération des prix depuis un runner GitHub prend 9 s, sans limitation de débit, ce qui lève une grande partie du risque sur l'IP partagée ([[risks]] R4) ; à surveiller sur plusieurs jours. Page servie compressée : le fichier de données pèse 264 Ko. Cron désactivé après 60 jours sans activité du dépôt ([[architecture]]).

## Incident de mise en ligne (à ne pas reproduire)

Le dépôt local avait été créé en SHA-256 et le dépôt distant aussi : GitHub l'accepte à la création mais les Actions ne savent pas en faire le checkout (« couldn't find remote ref » suivi d'un hash de 64 caractères). Il a fallu recréer le dépôt en SHA-1 (option par défaut à la création) et convertir l'historique local. Garder SHA-1.

## Ce qui manque

- Icônes des items.
- Frais de station : un montant unique par craft, pas un montant par ville.
- Serveurs West et East en dernier ([[roadmap]]).
- Maquette dans l'outil de design du propriétaire : un écran de tableau, à valider ([[conventions]]).
