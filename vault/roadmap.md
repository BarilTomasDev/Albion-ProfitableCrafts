# Roadmap

Retour à [[index]]. Estimations de durée : [[estimates]]. Décisions de périmètre : [[decisions]].

## V0 — Fondations

- Dépôt, TypeScript, tests, workflows vides.
- Extracteur de recettes depuis `items.json` vers `recipes.json` ([[data]]).
- Client API avec gzip, pacing et gestion des 429 ([[api]]).
- Critère : `recipes.json` généré, 100 requêtes de test passées sans 429.
- **État : V0 terminée (2026-12-05).** 21 tests unitaires, typecheck propre, sonde live : 101 requêtes, 0 throttle, 0 retry, 40 req/min ([[api]]). Reste à faire sur GitHub : valider la sonde depuis un runner (IP partagée, [[risks]] R4), ce qui demande un push.

## V1 — MVP

- **Europe seul**, T4 à T8 **sans enchantement ni artefact** (~850 items de base T3–T8 sans artefact, avant filtre de tier).
- Villes : achat et vente dans les 6 villes + Brecilien ; craft dans la ville de bonus de la catégorie ou une ville sans bonus.
- Taxes avec / sans Premium, frais de mise en vente, frais de station saisis par l'utilisateur, RRR sans Focus ([[formulas]]).
- Statut d'âge du prix et exclusion des prix absents ([[quality]]).
- Cycle Actions toutes les 30 min, déploiement Pages ([[architecture]]).
- **Conception visuelle avant l'interface** : maquettes validées par le propriétaire (tableau des routes, filtres, paramètres Premium et frais de station, badges d'âge du prix et de confiance, états vides et avertissements West/East), puis intégration. Les fichiers exportés sont nettoyés de toute métadonnée d'outil ([[conventions]]).
- Tableau trié et filtrable (catégorie, tier, ville de vente, Premium).
- Critère : un item de test calculé à la main correspond au site à 1 % près.
- **État : moteur de calcul écrit et mesuré sur données réelles ; interface faite avec le moteur dans le navigateur ([[front]]) ; workflow de cycle et de déploiement Pages écrit, pas encore exécuté sur GitHub (demande un push et l'activation de Pages).** Résultats dans [[quality]] : 41 routes rentables fiables sur 1 255, d'où la priorité du filtre de volume de la V2.

## V2 — Black Market, volume, enchantements

- Vente au Black Market (Caerleon) via `buy_price_max`.
- Historique et filtre de liquidité, score de confiance A/B/C ([[quality]]). **Fait (2026-12-05)** : 42 tests, mesure sur l'Europe dans [[quality]] ; 2 des 15 meilleurs profits bruts survivent au filtre.
- **Qualité obtenue au craft : fait (2026-12-05)**, voir [[formulas]] §5bis et [[quality]] ; 52 tests.
- **Chaîne de villes : fait (2026-12-05)** : combinaisons achat × craft × vente, modes d'approvisionnement, jambes figées, coût de transport paramétrable, comparaison de scénarios ([[formulas]] §5ter, mesure dans [[quality]]) ; 58 tests.
- **Black Market : fait (2026-12-06)** : vente instantanée sur le meilleur ordre d'achat, taxe seule sans frais de mise en vente ([[formulas]] §5), arrêt compté à Caerleon ; 61 tests. Sur l'Europe, les routes fiables passent de 1 378 à 1 760 combinaisons (bonus 0) et plusieurs sacs et armures de plaques y gagnent leur meilleure place. Réserve ❌ : la signification de `item_count` au Black Market et la quantité réellement disponible sur les ordres d'achat ne sont pas confirmées.
- **Frais de station par ville : fait (2026-12-06)** : formule par nutrition, tarif général et par ville, valeurs d'item tirées des dumps ([[formulas]] §3) ; 69 tests. Formule et hypothèse sur la valeur des équipements à calibrer en jeu ❌.
- **Raffinage : fait (2026-12-06)** : planches, barres, cuir, tissu et pierre taillée T4 à T8 sans enchantement, avec le bonus de raffinage de la ville ([[formulas]] §3bis) ; 73 tests. Calibré sur un lot réel de 1 261 planches.
- **Fabriquer ou acheter les ingrédients : fait (2026-12-06)** : jusqu'à 5 niveaux de fabrication d'ingrédients raffinés, choix du moins cher à chaque niveau ([[formulas]] §3ter) ; 81 tests. Le calcul passe d'environ 100 ms à 600 ms sur l'ensemble des combinaisons.
- À faire dans cette version : enchantements (équipement et ressources) ; poids et sécurité du transport ; Focus pour le raffinage.
- Enchantements `@1` à `@4` (recettes `_LEVEL`).

## V3 — Artefacts et recettes multiples

- Artefacts, jetons de faveur, recettes alternatives, ingrédients non retournables ([[data]]).

## V4 — Focus

- Coût Focus, profit par Focus, constante et efficacité calibrées en jeu ([[formulas]]).

## V5 — Journaux

- Journaux vides / pleins, fame de craft (`@destinyandjournalcraftfamefactor`) : nécessite sources supplémentaires ❌.

## V6 — Alertes et confort

- Alertes (route dépasse un seuil), tendances (branche `data`, [[architecture]]), exports, rafraîchissement ciblé d'une route.
- Alertes sur un site statique : notification navigateur seulement tant que l'onglet est ouvert, sinon flux (RSS) ou webhook depuis Actions.

## V7 — Serveurs West et East (en dernier)

Uniquement une fois le produit abouti et perfectionné sur l'Europe (décision du propriétaire).

- Mêmes workflows, paramétrés par hôte ; l'architecture et les formats de données restent dès le départ indépendants du serveur ([[architecture]]).
- Avertissements de couverture, seuils de fraîcheur adaptés ([[quality]]) ; mesure de la couverture réelle avant lancement, car elle est très faible aujourd'hui ([[api]]).
