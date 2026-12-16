# Règles de calcul

Retour à [[index]]. Données d'entrée : [[data]], [[api]]. Fiabilité : ✅ confirmé, 🟡 recoupé, ❌ non confirmé.

## 1. Taxes de marché

| Règle | Valeur | Niveau |
|---|---|---|
| Taxe de vente sans Premium | 8 % du prix de vente final | ✅ wiki officiel (extrait de recherche ; page non ouvrable directement, erreur 403) |
| Taxe de vente avec Premium | 4 % | ✅ idem |
| Frais de mise en vente (ordre de vente) | 2,5 % du prix affiché, identique avec ou sans Premium | ✅ idem |
| Frais de mise en place d'un ordre d'achat | 2,5 % | 🟡 cohérent avec guides 2024-2026 |
| Vente instantanée sur un ordre d'achat (dont Black Market) | taxe de vente seule, sans frais de mise en vente | 🟡 à confirmer en jeu |
| Achat instantané sur un ordre de vente | aucun frais | 🟡 à confirmer en jeu |

Aucun changement de ces taux trouvé en 2025 ; le dernier relèvement connu date de 2022-2023.

## 2. Retour de ressources (RRR)

`RRR = 1 − 1 / (1 + PB)` où PB = bonus de production local (en fraction) 🟡

- Base ville : **PB = 0,18** ✅ (`craftingbonus` / `refiningbonus` dans `craftingmodifiers.json`, `islandvalue` = 0 : pas de bonus sur île).
- Bonus de catégorie (équipement) : **+0,15** ✅ données du jeu. Raffinage de la ressource de la ville : +0,40 ✅.
- Focus : **+0,59** 🟡 dérivé : 43,5 % de retour avec Focus en ville sans bonus ⇒ PB 0,77 ⇒ 0,77 − 0,18 = 0,59. Non trouvé dans une source officielle.

Contrôle de cohérence avec des valeurs publiées par des guides (non officiels) :

| Cas | PB | RRR calculé | Valeur des guides |
|---|---|---|---|
| Ville, sans bonus, sans Focus | 0,18 | 15,3 % | 15,3 % |
| Ville, bonus de catégorie, sans Focus | 0,33 | 24,8 % | 24,8 % |
| Ville, sans bonus, Focus | 0,77 | 43,5 % | 43,5 % |
| Ville, bonus de catégorie, Focus | 0,92 | 47,9 % | 47,9 % |
| Raffinage avec bonus, sans / avec Focus | 0,58 / 1,17 | 36,7 % / 53,9 % | 36,7 % / 53,9 % |

- Bonus quotidiens d'événement : absents des données publiques ❌ → paramètre utilisateur (défaut 0).
- Ne s'applique pas aux ingrédients `@maxreturnamount="0"` (artefacts, cape de base, jetons) ✅.
- Le retour est une espérance statistique, pas un gain garanti par craft.

### Bonus de crafting par ville ✅ (`craftingmodifiers.json`, noms via `world.json`)

| Ville | Catégories à +15 % |
|---|---|
| Thetford | mace, naturestaff, firestaff, leather_armor, cloth_helmet |
| Lymhurst | sword, bow, arcanestaff, leather_helmet, leather_shoes |
| Bridgewatch | crossbow, dagger, cursestaff, plate_armor, cloth_shoes |
| Martlock | axe, quarterstaff, froststaff, plate_shoes, offhand |
| Fort Sterling | hammer, spear, holystaff, plate_helmet, cloth_armor |
| Caerleon | gatherergear, tools, food, knuckles, shapeshifterstaff |
| Brecilien | cape, bag, potion |
| Arthur's Rest | axe, crossbow, hammer, mace, sword, knuckles, plate (3) |
| Merlyn's Rest | bow, dagger, quarterstaff, spear, naturestaff, shapeshifterstaff, leather (3) |
| Morgana's Rest | 5 bâtons, cloth (3) |

Chaque item se rattache à sa catégorie par `@craftingcategory`.

## 3. Frais de station

`frais = valeur_item × 0,1125 × (tarif par 100 nutrition) / 100` ✅ pour le raffinage (mesure en jeu, 2026-12-06 : 100 planches T4 à 300 par 100 nutrition ont coûté 540 silver, soit 16 × 0,1125 × 3 = 5,4 par craft) ; 🟡 pour l'équipement

- Source de la formule : note de patch relayée par des guides (« silver par 100 nutrition », nutrition = valeur d'item × 0,1125), non reconfirmée en jeu ❌.
- **Valeur d'item** : les dumps portent `@itemvalue` sur les ressources (T4 = 16, T5 = 32, T6 = 64, T7 = 128, T8 = 256 ✅, soit 2 à la puissance du tier) mais pas sur les équipements. Hypothèse 🟡 : la valeur d'un craft est la somme des valeurs de ses ingrédients (épée T4 : 16 barres × 16 + 8 cuirs × 16 = 384). Un équipement utilisé comme ingrédient prend la somme de sa propre recette (141 cas dérivés). Les ressources enchantées portent leur `@itemvalue` ✅ (T4 : 32, 64, 128, 256 de .1 à .4), sous le nom sans suffixe (`T4_METALBAR_LEVEL1` pour l'item de marché `T4_METALBAR_LEVEL1@1`). Couverture : 9 070 recettes d'équipement T4 à T8 sur 9 095, dont 7 231 enchantées sur 7 251 (mesure du 2026-12-07). Une recette sans valeur n'est pas facturée et porte le drapeau `station-fee-unknown`.
- Le **tarif par 100 nutrition** est fixé par le propriétaire de la station : saisie utilisateur, général ou par ville de craft (`stationFeePer100Nutrition`, `stationFeeByCity`). Défaut 0.
- Un montant fixe par craft reste possible (`stationFeePerCraft`) et s'ajoute.
- Valeur de référence : à 100 par 100 nutrition, une épée T4 coûte 43,2 en frais.
- Mesure en jeu du 2026-12-06 : la formule est confirmée pour le raffinage (voir plus haut). Reste à la confirmer pour un équipement, dont la valeur d'item est une hypothèse.

## 4. Focus

- Focus de base par craft : `@craftingfocus` ✅ (ex. épée T4 : 1 286).
- Coût effectif : `base × 0,5^(efficacité / 10000)` 🟡 (un projet communautaire). La composition de l'efficacité (maîtrise et spécialisations) n'est pas confirmée ❌ → MVP : l'utilisateur saisit directement son coût ou son efficacité.
- Réserve quotidienne : 10 000 Focus par jour avec Premium, plafond 30 000 🟡 (guides).

## 5. Profit d'une route

Route : achat des matériaux en ville A, craft en ville C, vente en ville V.

```
coût_matériaux = Σ quantité × prix_achat × (1 − RRR)        # RRR = 0 si ingrédient non retournable
revenu_ordre   = prix_vente × (1 − taxe − 0,025)             # ordre de vente
revenu_instant = prix_achat_max × (1 − taxe)                 # vente sur un ordre d'achat (Black Market), implémenté ; traitement exact des frais ❌
profit = revenu − coût_matériaux − frais_station − @silver
```

- Prix d'achat des matériaux : `sell_price_min` (achat instantané) par défaut.
- Recette multiple : une route par recette ([[data]]).
- Qualité du produit : voir §5bis. Le revenu est l'espérance sur la distribution de qualité.

### 5bis. Qualité obtenue au craft

- Tirage de base 🟡 : Normal 68,9 %, Bon 25 %, Exceptionnel 5 %, Excellent 1 %, Chef-d'œuvre 0,1 % (wiki officiel et guides concordants).
- Le bonus de qualité donne des tirages supplémentaires, 100 points pour un tirage 🟡 ; le résultat est le meilleur des tirages. Avec 1 000 points (11 tirages), le modèle donne 1,7 / 48,4 / 38,5 / 10,4 / 1,1 %, très proche des estimations de joueurs au maximum de spécialisation (environ 1,8 / 48,5 / 37,6 / 11,1 / 1,1 %).
- Passage entre spécialisation du joueur et points de bonus : ❌ non trouvé. Trois préréglages dans l'outil : 0, 500, 1 000 points.
- Un item au `@maxqualitylevel` de 1 (les 50 outils T4 à T8) est toujours Normal ✅ (dumps).
- Prix par qualité : une qualité sans annonce est valorisée au prix de la qualité inférieure la plus proche ; sans annonce inférieure, sa part ne vaut rien. Une route n'existe que si au moins la moitié de la distribution a un prix. Une qualité ne prend jamais le prix d'une qualité supérieure.
- Résultats toujours accompagnés d'un score de confiance ([[quality]]).

### 5ter. Chaîne de villes (achat, craft, vente)

Le moteur énumère toutes les combinaisons ville d'achat × ville de craft × ville de vente (7 villes de marché).

- Modes d'approvisionnement : `cheapest` (chaque matériau à sa ville la moins chère), `single` (tous les matériaux dans une seule ville), `both` (les deux, pour comparer).
- Chaque route porte `buyCities`, `craftCity`, `sellCity`, la liste des arrêts distincts (`stops`) et le nombre de jambes de transport (`legs`, 0 si tout se fait dans une ville).
- Coût de transport : paramètre `transportCostPerLeg` (par déplacement) divisé par `craftsPerTrip` (nombre de crafts par voyage, 50 par défaut), ajouté au coût de la route. Valeur par défaut 0 : le transport n'est pas estimé ❌ (le poids des items et les zones dangereuses ne sont pas modélisés).
- Le bonus de ville s'applique à la ville de craft seulement ([[formulas]] §2) ; le prix d'achat vient de la ville d'achat, le prix de vente de la ville de vente.
- Scénarios de comparaison (`src/calc/ranking.ts`) : libre, une seule ville d'achat, achat dans la ville de craft, tout dans une ville ; sert à mesurer ce que vaut le déplacement.

## 6. Hors MVP

Journaux (fame, remplissage), rendement par heure de craft, transport, taxes de territoire : voir [[roadmap]].

## 3ter. Fabriquer un ingrédient plutôt que l'acheter

- Paramètre `maxDepth` (0 à 5, 5 par défaut dans le site). Pour chaque ingrédient raffiné d'une recette, le moteur compare son prix d'achat le plus bas et son coût de fabrication, et garde le moins cher. Le coût de fabrication se calcule de la même façon sur les ingrédients de cette recette, jusqu'à `maxDepth` niveaux (planche T5 : 3 bois + 1 planche T4, elle-même 2 bois + 1 planche T3, etc.).
- Chaque niveau a son retour de ressources (le retour d'un ingrédient réduit son coût, qu'il soit acheté ou fabriqué), ses frais de station et la ville de craft la moins chère parmi les villes de craft retenues.
- Les villes de ces crafts et des achats de feuilles s'ajoutent aux arrêts de l'itinéraire. Avec le mode « une seule ville d'achat », tous les achats, y compris le bois des ingrédients fabriqués, se font dans cette ville.
- Limites ❌ : pas de coût de temps ni de Focus par niveau ; les quantités à acheter grandissent avec la profondeur et le carnet d'ordres n'est pas modélisé ; un chemin qui multiplie les villes d'achat n'est pénalisé que par le coût de transport saisi (0 par défaut).
- Seules les ressources raffinées non enchantées sont fabricables (table `refiningTable`) ; l'équipement utilisé comme ingrédient reste acheté.
