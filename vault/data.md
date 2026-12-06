# Données du jeu et volumétrie

Retour à [[index]]. Limites de requêtes : [[api]]. Formules : [[formulas]].

## Dumps ✅

- Dépôt `ao-data/ao-bin-dumps`, branche `master`, non archivé. Dernières mises à jour : 2026-11-26, 2026-11-02, 2026-10-12 (rythme de 2 à 4 semaines, souvent aligné sur les patchs).
- `items.json` : 17,5 Mo (recettes, temps, Focus). `formatted/items.json` : 24,4 Mo (noms). `localization.json` : 94 Mo, **à ne pas utiliser**.
- `craftingmodifiers.json` : bonus de crafting par ville et par catégorie ([[formulas]]).
- `formatted/world.json` : correspondance identifiants de zones et noms.
- `marketplace_*.json` : « demande garantie » (planchers de prix), **pas** les taxes. Hors périmètre.
- Les autres fichiers à variantes `_asia` / `_europe` ne concernent pas les recettes ; `items.json` est unique pour les trois serveurs. Un décalage de patch entre serveurs reste possible ❌.

## Recettes dans `items.json`

Chaque item de craft porte `craftingrequirements` : `@silver`, `@time` (heures), `@craftingfocus` (Focus de base), liste `craftresource` (`@uniquename`, `@count`, parfois `@maxreturnamount="0"`). Les enchantements sont dans `enchantments/enchantment` avec leur propre recette (ressources `_LEVEL1..4`) et `upgraderequirements` (runes, âmes, reliques).

Particularités :

- **Recettes multiples** : 605 items équipement ont plusieurs recettes (artefact ou jeton de faveur). Une route par recette.
- **`@maxreturnamount="0"`** : l'ingrédient n'est jamais retourné (artefacts, cape de base, jetons de quête/faction). Le retour de ressources ne s'applique pas à eux.
- Les ingrédients de type jeton de quête royal/Avalon ne sont pas échangeables : recettes à exclure.
- **`@itemvalue` absent** : la valeur d'item (frais de station) n'est pas dans les dumps ([[formulas]]).
- `@craftingcategory` (ex. `sword`, `plate_armor`, `offhand`, `gatherergear`, `tools`) relie l'item aux bonus de ville.

## Ressources raffinées

`extractCraftItems` lit aussi la section `simpleitem` : les entrées de sous-catégorie `refinedresources` (planches, barres de métal, cuir, tissu, pierre taillée), tiers 2 à 8 (les recettes de raffinage partent du tier 2 et une chaîne de fabrication en a besoin), sans les variantes `_LEVEL` (enchantements, pas encore couverts). 30 items de base en plus ; qualité toujours Normale ; la recette alternative avec jeton de faction est marquée non échangeable. Leur `@craftingcategory` (`wood`, `ore`, `hide`, `fiber`, `rock`) relie la ressource au bonus de ville ([[formulas]] §3bis).

## Volumétrie (équipement T3–T8 de la catégorie arme, armure, casque, bottes, cape, main gauche, sac, tenue de récolte, outil)

| Élément | Valeur |
|---|---|
| Items de base avec recette | 1 521 (49 items de vanité sans ingrédient exclus) |
| Variantes enchantées `@1` à `@4` | 5 471 |
| **Identifiants à interroger (produits)** | **6 992** |
| Recettes (une par alternative) | 10 242 |
| Items dont une recette demande un artefact | 3 595 (variantes comprises) |
| Items dont une recette demande un jeton non échangeable | 629 |
| Ingrédients échangeables distincts | 846 (740 artefacts ou jetons de faveur, 106 autres) |
| **Total identifiants** | **7 838** (mesuré par l'extracteur, V0) |

Qualités : 5 ; lieux utiles : 8 (6 villes, Brecilien, Black Market) ; serveurs : 3.

## Requêtes par cycle de prix

- Identifiants par URL : ~176 à 180 (limite 4096 car.).
- Par serveur : mesuré **49 requêtes** pour 7 838 identifiants (V0) ; 3 serveurs ≈ **147**.
- Passe 2 « historique » uniquement pour les candidats rentables (~500 identifiants) : ~3 à 10 requêtes par serveur selon les qualités demandées.
- Total ≈ **150 à 180 requêtes pour les 3 serveurs**.

## Durée d'un cycle

- Contrainte : 100/min et 300/5 min par IP ([[api]]). 180 requêtes tiennent sous 300/5 min.
- Pacing proposé : 1 requête toutes les 1,5 s (40/min) → 45 requêtes ≈ 1,2 min par serveur ; **~4 à 5 min pour les 3 serveurs**, calcul et build compris ~6 min.
- Mesure : une requête de 176 items prend ~0,2 s ; le goulot est le pacing, pas le réseau.
- Poids : 70 Ko gzip par requête, ~3 Mo par serveur et par cycle, ~90 Mo décompressés par serveur si les 5 qualités sont demandées ; filtre `qualities=1` en MVP.

## Sorties publiées (cible)

- `data/recipes.json` : 3,2 Mo, un item par ligne, versionné, régénéré seulement si les dumps changent (SHA de la source enregistré).
- Par serveur : prix retenus + routes calculées, quelques centaines de Ko à quelques Mo.
- Aucune donnée brute de prix dans git ([[architecture]]).
