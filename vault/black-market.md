# Page Black Market

Retour à [[index]]. Règles communes : [[formulas]]. Données : [[api]], [[data]]. Interface générale : [[front]].

## Méthode chiffrée

Crafter sans spécialisation (et sans Focus par défaut) dans une ville royale, transporter à Caerleon, vendre au Black Market. Page `site/black-market.html`, calcul dans `src/calc/black-market.ts`.

Une ligne par modèle × tier (T4 à T8) × enchantement (.0 à .4) de la famille choisie (`@craftingcategory`).

## Formules

```
RRR            = 1 − 1 / (1 + bonus total)
bonus total    = base ville + bonus de spécialité (si la famille y a droit) + Focus (si coché)
coût de craft  = Σ ressources × prix × (1 − RRR) + Σ non rendus × prix + frais de station + @silver
frais station  = valeur_item × 0,1125 × tarif / 100 + montant fixe
revenu direct  = buy_price_max × (1 − taxe)                  # ordres d'achat du Black Market
revenu ordre   = sell_price_min × (1 − taxe − 0,025)         # ordre de vente au Black Market
profit net     = revenu − coût de craft
marge          = profit net / coût de craft
profit espéré  = profit net × (1 − perte) − coût de craft × perte
```

| Valeur | Réglage | Niveau |
|---|---|---|
| Base ville royale +0,18, spécialité +0,15 | `data/city-bonuses.json` (dumps) | ✅ |
| Focus +0,59 | `data/black-market-config.json` | 🟡 dérivé ([[formulas]] §2) |
| Taxe 4 % Premium, 8 % sinon ; mise en vente 2,5 % | `src/calc/formulas.ts` | ✅ [[formulas]] §1 |
| Vente directe au Black Market : taxe seule | | 🟡 à confirmer en jeu |
| Frais de station d'un équipement | | 🟡 [[formulas]] §3 |

Les ressources rendues sont les barres, tissus, cuirs et planches. Les artefacts, jetons de faveur et capes de base ne le sont jamais (`@maxreturnamount="0"` des dumps ✅).

## Hypothèses

- Matières et artefacts achetés à `sell_price_min` dans la ville de craft (achat immédiat, sans frais).
- Deux recettes (artefact ou jeton de faveur) : la mieux renseignée, puis la plus fraîche, puis la moins chère.
- Qualité de référence : Normale par défaut. Le prix est celui de la qualité choisie, sans espérance sur le tirage (à la différence de la page Routes, [[formulas]] §5bis) et sans repli sur une qualité voisine. Un item limité à Normal reste à Normal.
- Craft direct en .1 à .4 avec des ressources enchantées. L'amélioration d'un item par runes, âmes ou reliques n'est pas chiffrée.
- Mode « ordre de vente » : le prix est `sell_price_min` du Black Market, car appliqué à `buy_price_max` ce mode rapporterait toujours moins que la vente directe. Délai et probabilité de vente non modélisés ❌.
- Le taux de perte porte sur toute la cargaison : coût de craft perdu, aucun revenu. Saisi par l'utilisateur, 0 par défaut.
- Budget : parts égales entre les lignes cochées, crafts entiers, au coût net (ressources rendues réinvesties). L'avance réelle des premiers crafts est donc plus élevée. La quantité n'est pas plafonnée par le volume vendu ni par la profondeur des ordres d'achat ❌.
- Couleurs de marge : négative, faible sous 15 % (`lowMargin`), bonne au-delà.
- Familles : toutes celles des recettes sont proposées. Ce que le Black Market achète réellement dans chacune n'a pas été vérifié ❌.

## Réglages éditables

`data/black-market-config.json` : villes proposées, bonus de Focus, âge limite par défaut (24 h), seuil de marge faible, famille et ville par défaut. Recopié dans les données du site au build.

## Sources de données

- **Recettes** : `site/data/black-market.json`, produit par `npm run build:data` (sans requête de prix) à partir de `data/recipes.json`, `item-values.json`, `item-names.json` et `city-bonuses.json`. Format dans `src/site/black-market-data.ts`. Non versionné. Environ 3 Mo avant compression.
- **Prix** : demandés par le navigateur à l'Albion Online Data Project (serveur Europe), pour la famille affichée seulement : lieux `Black Market` et les cinq villes royales, qualités 1 à 5. Conservés tant que la page reste ouverte ; « Actualiser les prix » redemande.
- **Volume** : historique `time-scale=24` du lieu `Black Market`, moyenne sur 7 jours. La sémantique de `item_count` n'est pas documentée ❌ ([[api]]). Beaucoup d'items n'ont aucune série en qualité Normale (mesuré le 2026-12-07 sur les armures de plaques : séries présentes seulement pour d'autres qualités, identiques que l'item soit demandé seul ou avec sa famille) ✅, d'où l'affichage du volume toutes qualités à côté.

## Prix absents ou vieux

Une ligne sans prix reste affichée, sans chiffres, avec la mention de ce qui manque. Un prix plus vieux que le seuil réglable n'est pas écarté : la ligne est grisée, classée après les lignes fraîches et exclue des deux meilleurs chiffres du résumé. L'API ne semble pas renvoyer de prix de plus de 24 h 🟡 ([[api]]), un seuil plus haut change donc peu de chose.

## Contrôle de calcul

Armure démoniaque T4.0, 16 barres d'acier à 425, artefact à 2 000, retour imposé à 15 %, vente directe à 14 000 sans Premium : coût de craft 7 780 hors station, revenu net 12 880, profit 5 100 (test `reference case` de `test/black-market.test.ts`).

En jeu le modèle ne donne pas 15 % : 15,25 % dans une ville sans spécialité (coût 7 763) et 24,8 % à Bridgewatch pour une armure de plaques (coût 7 113).
