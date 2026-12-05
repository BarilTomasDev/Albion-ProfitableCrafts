# API de prix (Albion Online Data Project)

Retour à [[index]]. Contexte d'usage : [[architecture]]. Volumes : [[data]].

Mesures faites le 2026-12-05 depuis la machine de développement.

## Hôtes et endpoints ✅

| Serveur | Hôte |
|---|---|
| Europe | `https://europe.albion-online-data.com` |
| West (Americas) | `https://west.albion-online-data.com` |
| East (Asia) | `https://east.albion-online-data.com` |

Spec Swagger : `/api/v2/swagger_doc` ; interface : `/api-docs`. Endpoints :

- `/api/v2/stats/prices/{ids}` : prix actuels (`locations`, `qualities`)
- `/api/v2/stats/history/{ids}` : historique agrégé (`time-scale` 1, 6 ou 24 h, `date`, `end_date`)
- `/api/v2/stats/charts/{ids}` : même famille que l'historique
- `/api/v2/stats/orderbook/{ids}` : niveaux de prix agrégés
- `/api/v2/stats/gold`, `/festivities`, `/identifier/{id}`

Les trois serveurs répondent aux mêmes endpoints (prices testé sur les trois ✅).

## Limites ✅

- **100 requêtes/minute et 300 requêtes/5 minutes, par IP** (description de la spec Swagger actuelle). Les extraits de recherche et d'anciennes pages citent 180/min : information périmée, ne pas utiliser.
- **Compression obligatoire** : sans `Accept-Encoding` (gzip, deflate, br, zstd), limite à **1 requête par 5 minutes**. Constaté : ma première requête sans gzip a reçu 429.
- 429 avec en-têtes `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (epoch). Ignorer les 429 entraîne un **bannissement de 5 minutes**, répété à chaque récidive.
- **URL ≤ 4096 caractères** ; aucun plafond d'items documenté autre que la longueur d'URL.
- Non documenté : la limite est-elle commune aux trois hôtes ? Hypothèse prudente : oui.
- Non documenté : un 304 (ETag présent, `cache-control: max-age=0, must-revalidate`) compte-t-il dans la limite ?

## Mesures

| Mesure | Résultat |
|---|---|
| Items par URL de prix, 8 lieux | 176 (URL de 3 998 car.), ~180 avec filtre `qualities=1` |
| Lignes pour 176 items × 8 lieux, sans filtre qualité | 7 040 (5 qualités par item et lieu) |
| Poids de cette réponse | 2,2 Mo en clair, 70 Ko en gzip, 0,2 s |
| Avec `qualities=1` | 0,46 Mo en clair pour 180 items |
| Lieux par défaut | Black Market, Bridgewatch, Brecilien, Caerleon, Fort Sterling, Lymhurst, Martlock, Thetford |
| Lieux « Rest » (Arthur's, Merlyn's, Morgana's) | non testés ❌ |

Champs d'une ligne de prix : `item_id`, `city`, `quality`, `sell_price_min`, `sell_price_max`, `buy_price_min`, `buy_price_max` et leurs `_date`. Prix absent : `0` et date `0001-01-01`.
Item enchanté : suffixe `@1` à `@4` (ex. `T4_MAIN_SWORD@1`).

## Fraîcheur et couverture (échantillon unique, samedi soir, Europe)

- **Aucun prix de plus de 24 h n'est renvoyé** dans trois échantillons (âge max ≈ 24 h). Hypothèse : purge côté serveur, non documentée 🟡.
- T4–T6 sans enchantement, qualité 1, 8 lieux : prix de vente présent pour 16 à 37 % des cas selon la ville ; Caerleon n'a aucun prix de moins de 6 h dans l'échantillon.
- Échantillon plus large (items T3 à T8 et enchantés, toutes qualités) : 3 à 8 % de présence par ville.
- West : 9 prix sur 35 lignes testées ; East : 2 sur 35 (plus ancien : 8 h). Couverture très faible hors Europe.
- Un seul instantané : à répéter à plusieurs heures avant de fixer des seuils (voir [[quality]]).

## Sonde V0 (client du dépôt, 2026-12-05)

- 101 requêtes de prix paginées sur Europe, 8 lieux, `qualities=1` : **0 réponse 429, 0 retry**, 40,2 requêtes/minute, 151 s, 128 248 lignes, 41 Mo décompressés.
- Limites déclarées relues dans la spec au démarrage : 100/min et 300/5 min (conforme).
- Une passe complète (7 838 identifiants) = **49 requêtes** avec 8 lieux et `qualities=1`.
- Mesuré depuis une IP résidentielle, pas depuis un runner GitHub ❌ (voir [[risks]] R4).

## Historique (volume)

- `history` renvoie par série (lieu, item, qualité) une liste de `item_count`, `avg_price`, `timestamp` ; défaut 30 jours ✅.
- Exemple mesuré : 57 séries pour 3 items × 3 lieux × 3 qualités = 10,8 Ko gzip.
- La spec indique « basé sur les ordres de vente uniquement ». La sémantique exacte de `item_count` (ventes observées ou annonces) n'est pas documentée ❌ : à valider avant d'en faire un seuil de liquidité.

## Autres sites et flux temps réel (2026-12-06)

- Un site tiers de calcul de raffinage affiche « Prices: Albion Online Data Project (live) » : même source de prix que nous ✅. Son navigateur n'appelle aucune API de prix ; changer de région déclenche un rendu côté serveur de la page, donc les prix viennent de son propre serveur (comment il les récupère : non visible ❌). Il indique l'âge des prix par item (20 h pour un item européen le soir) et un niveau de confiance (HIGH / AVG) : mêmes limites de fraîcheur que nous, même idée que le score A/B/C ([[quality]]).
- La page « Developer Information » du projet liste des serveurs NATS publics par région, avec des sujets dédupliqués (prix de l'or, ordres du marché, historiques) 🟡. Un flux continu demande un processus qui tourne en permanence, ce qui ne tient pas sur Pages ; une tâche Actions qui écoute quelques minutes toutes les 30 minutes serait possible mais non testée. Des sources non officielles signalent aussi que le chiffrement des données du jeu depuis 2024 empêche la capture des ordres de marché par certains clients ❌ : à confirmer avant tout travail. Pour l'instant, on reste sur l'API REST ([[architecture]]).

