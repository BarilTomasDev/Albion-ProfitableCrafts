# Qualité des données

Retour à [[index]]. Mesures sous-jacentes : [[api]]. Formules : [[formulas]].

## Problème

Les prix viennent d'uploads de joueurs. Observé : couverture partielle (16 à 37 % des cases utiles en Europe, bien moins ailleurs), prix jamais plus vieux que ~24 h, âges très hétérogènes d'un lieu à l'autre.

## Prix absents ou périmés

| Âge du prix | Statut | Traitement |
|---|---|---|
| ≤ 2 h | frais | utilisé tel quel |
| 2 à 6 h | correct | utilisé, badge d'âge |
| 6 à 24 h | ancien | utilisé, route marquée « à risque », confiance abaissée |
| absent (0) | aucune donnée | route exclue du classement principal |

- Le prix d'un **matériau** absent invalide la route ; on ne le remplace pas par une valeur inventée.
- Possibilité de repli explicite, désactivée par défaut : dernier prix connu conservé dans le cycle suivant (cache de 24 h à 72 h) avec badge « ancien ».
- Seuils à ajuster après des mesures répétées à plusieurs heures (un seul instantané à ce jour).

## Prix aberrants (annonces piège, erreurs de saisie)

- Comparer le prix courant à la moyenne d'historique 7 jours (`avg_price`) ; écart > 25 % → signal, > 60 % → route ignorée.
- Pour les matériaux, préférer la médiane des lieux frais voisins en dernier contrôle.
- L'endpoint `orderbook` (niveaux de prix) permet de vérifier la profondeur sur les candidats seulement.

## Volume de vente pour éviter les faux profits

- Source : `history`, `time-scale=24`, champ `item_count` par jour ([[api]]).
- Sémantique exacte de `item_count` non documentée ❌ : valider sur des items connus avant d'en faire un seuil.
- Règles :
  - volume moyen 7 jours en dessous d'un minimum (défaut 5 par jour hors Black Market, à calibrer) → route « illiquide » ;
  - quantité réaliste d'une fournée = `min(quantité craftable, 20 % × volume quotidien)` ;
  - `profit réaliste = profit unitaire × quantité réaliste`.
- L'historique n'est demandé que pour les candidats dont le profit dépasse un seuil (passe 2, [[data]]).

## Score de confiance (A, B, C)

Combinaison de : âge du plus ancien prix de la route, écart à l'historique, volume, nombre de prix indépendants. Affiché sur chaque route ; tri par défaut sur le profit réaliste pour les routes A et B.

## Serveurs West et East

Couverture mesurée très faible : résultats affichés avec avertissement, seuils de fraîcheur plus larges optionnels, et pas de classement « top » tant que le nombre de routes fiables est insuffisant.

## Mesure sur données réelles (moteur V1, Europe, 2026-12-05, samedi soir)

Périmètre : T4 à T8, sans enchantement ni artefact, qualité 1, 7 villes, Premium, frais de station à 0, aucune vérification de volume. 574 recettes, 3 requêtes API.

| Indicateur | Résultat |
|---|---|
| Recettes avec tous les matériaux et au moins un prix de vente frais (≤ 24 h) | 474 sur 574 (82,6 %) |
| Routes calculées | 1 255 |
| Routes rentables | 359 (28,6 %) |
| Routes rentables avec confiance A ou B (prix ≤ 6 h), sans drapeau d'anomalie | **41** |
| Routes rentables de confiance C (prix de 6 à 24 h) | 318 |
| Âge médian du prix le plus ancien d'une route | 12,8 h ; 13 % des routes ont tous leurs prix ≤ 6 h |

Lecture :

- Les matériaux (4 familles de ressources raffinées) sont presque toujours cotés. Le point faible est le **prix de vente du produit fini**, souvent unique et ancien.
- Les meilleurs profits bruts sont de faux profits typiques : objets T7 et T8 à plus de 300 000 argent avec une seule annonce vieille de 10 à 20 h. Des marges de 789 % à 917 % apparaissent sur des objets T4, ce qui signale une annonce isolée ou erronée.
- Le drapeau d'écart à la médiane des villes ne suffit pas (il exige 3 prix) : le **volume et l'historique sont indispensables** avant de présenter un classement (V2, voir [[roadmap]]).
- Chiffres d'un seul instantané, à répéter à d'autres heures.

## Filtre de volume et d'historique (V2, implémenté)

Code : `src/calc/liquidity.ts`. Appliqué seulement aux routes rentables, avec une passe d'historique (`time-scale=24`, 8 jours, qualités 1 à 5, 4 requêtes pour 197 items).

Règles et valeurs de départ (à calibrer) :

| Règle | Valeur |
|---|---|
| Fenêtre | 7 jours, jours sans vente comptés à zéro |
| Volume minimum | 5 par jour |
| Jours actifs minimum | 3 sur 7 |
| Écart de prix au-dessus de la moyenne pondérée | signalé au-delà de 25 %, route rejetée au-delà de 60 % |
| Part du volume réaliste pour un artisan | 20 % |
| Prix de calcul prudent | le plus bas entre le prix actuel et la moyenne 7 jours |
| Confiance finale | la pire entre l'âge des prix (A ≤ 2 h, B ≤ 6 h) et le volume (A ≥ 30, B ≥ 10 par jour) |

Statuts : `ok`, `no-history`, `other-qualities-only`, `thin-history`, `illiquid`, `price-spike`.

Résultat sur l'Europe (même instantané que ci-dessus) :

| Statut des 359 routes rentables | Routes |
|---|---|
| ok | 108 (78 restent rentables au prix prudent) |
| no-history (aucune vente en 7 jours) | 128 |
| thin-history | 61 |
| other-qualities-only | 20 |
| price-spike | 27 |
| illiquid | 15 |

- Des 15 meilleurs profits bruts, **2 seulement survivent** ; tous les cas à marge de 789 % à 917 % et les objets T7 et T8 à une seule annonce n'ont aucune vente dans l'historique.
- **78 routes fiables**, dont 58 sur des outils et 9 sur des tenues de récolte. Les armes et armures trouvent peu de ventes en qualité Normale.
- **Découverte** : l'historique est par qualité. Exemple : l'épée T6 se vend surtout en qualité 2 (889 ventes en 7 jours) et pas en qualité 1. Un historique limité à la qualité 1 aurait classé de bons objets comme absents ; le statut `other-qualities-only` les distingue.
- Conséquence : la qualité obtenue au craft n'est pas modélisée ([[formulas]] §5 ❌). Tant qu'elle ne l'est pas, les routes d'armes et d'armures sont sous-évaluées ou impossibles à juger ; le résultat est le plus fiable pour les objets sans qualité (outils).
- Confiance : 74 des 78 routes sont de confiance C, car les prix ont plus de 6 h. À refaire à d'autres heures pour savoir si c'est structurel.
- `item_count` reste de sémantique non documentée ❌ : les volumes (jusqu'à plusieurs centaines par jour pour des outils T7) sont plausibles mais non vérifiés.
- Le « profit réaliste » (profit prudent × quantité réaliste) ignore le temps de craft, le Focus et la limite de stock d'un artisan.

### Avec la qualité du craft modélisée (2026-12-05, même instantané)

Le revenu devient l'espérance sur la distribution de qualité ([[formulas]] §5bis) ; chaque qualité est ancrée sur sa propre moyenne hebdomadaire et la quantité réaliste est limitée par la qualité qui se vend le moins.

| Bonus de qualité | Items routables | Routes rentables | Routes fiables | Dont outils / tenues de récolte |
|---|---|---|---|---|
| 0 | 474 / 574 | 370 | 71 | 58 / 7 |
| 500 | 523 / 574 | 498 | 75 | 59 / 11 |
| 1 000 | 523 / 574 | 551 | 83 | 59 / 18 |

- Un bon bonus de qualité augmente beaucoup le nombre de routes rentables (370 à 551), mais pas les routes fiables : les armes et armures restent souvent sans vente suffisante, ou invisibles dans l'historique.
- Les statuts dominants hors `ok` sont `no-history` (157 à 260) et `illiquid` (59 à 108).
- Défaut corrigé en cours de route : les outils n'ont pas de qualité (`@maxqualitylevel` = 1) ; sans cette règle, 58 routes d'outils disparaissaient à tort.
- Presque toutes les routes fiables sont de confiance C (prix de 6 à 24 h).


### Chaîne de villes et valeur du déplacement (2026-12-05, Europe, même jour)

Mesure sur les routes fiables (historique suffisant), meilleur profit réaliste par item (profit par craft × crafts par jour réalistes), additionné sur les items. Coût de transport laissé à 0, donc ces chiffres sont des plafonds.

| Bonus de qualité | Libre | Une ville d'achat | Achat là où l'on craft | Tout dans une ville |
|---|---|---|---|---|
| 0 | 7,05 M (28 items) | 6,80 M (28) | 3,91 M (25) | 1,45 M (17) |
| 500 | 7,64 M (30) | 7,33 M (30) | 4,24 M (27) | 1,68 M (18) |
| 1 000 | 7,74 M (33) | 7,45 M (33) | 4,38 M (29) | 1,84 M (22) |

- Rester dans une seule ville retire environ 75 à 80 % du profit possible et 11 items sur 28 à 33 : le déplacement vaut cher.
- Passer de plusieurs villes d'achat à une seule en perd peu (environ 4 %) : un seul arrêt d'achat suffit presque toujours.
- Les meilleurs plans sont des outils : achat à Fort Sterling, craft à Caerleon (bonus de 15 % sur les outils), vente à Lymhurst, Brecilien ou Thetford, 2 jambes. Cohérent avec les bonus de ville ([[formulas]] §2).
- Le nombre de combinaisons (43 000 à 56 000 par instantané) reste calculable dans le navigateur ; les routes fiables sont toutes de confiance C.
- Limite : les chiffres supposent que le profit se répète chaque jour sans que les prix bougent ; l'achat répété de matériaux dans une seule ville les fait monter (profondeur du carnet non modélisée ❌).
