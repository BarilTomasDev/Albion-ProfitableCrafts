# Architecture

Retour à [[index]]. Voir aussi [[api]], [[data]], [[decisions]].

## Comparaison

| Critère | A. Actions planifiées + JSON statiques | B. Appels API directs depuis le navigateur |
|---|---|---|
| CORS | sans objet | ✅ `access-control-allow-origin: *` mesuré, GET simple sans préflight |
| Limites API (par IP) | une seule IP à gérer, pacing maîtrisé | chaque visiteur refait ~45 requêtes/serveur ; 100 req/min par IP |
| Charge pour le projet communautaire | 1 cycle toutes les 30 min | 1 cycle par visiteur et par visite |
| « Tourne en boucle » | ✅ sans onglet ouvert | ❌ uniquement onglet ouvert |
| Historique / tendances | possible | impossible |
| Calcul | une fois, partagé | ~7 000 items × routes recalculés par visiteur |
| Coût | 0 € si dépôt public | 0 € |

## Recommandation : A, avec un rafraîchissement ciblé en B

- Actions : récupère, calcule, déploie des JSON statiques.
- Navigateur : charge les JSON, applique les paramètres utilisateur (Premium, bonus quotidien, frais de station, Focus) et peut rafraîchir **un item ou une route** (quelques requêtes) via CORS.

## Workflows

1. `update-recipes` (hebdomadaire + manuel) : compare le SHA du dépôt de dumps, régénère `recipes.json` compact (voir [[data]]), commit uniquement si changement.
2. `update-site` (cron minutes 7 et 37, manuel, push) : écrit dans le dépôt `.github/workflows/update-site.yml` ; compile le moteur, récupère prix et historique, publie `site/` sur Pages. Le navigateur fait le calcul ([[front]]). Voir [[estimates]] pour les minutes consommées.

## Stockage et limites GitHub

- **Ne pas commiter les JSON de prix** : ~2 à 3 Mo/cycle × 48 cycles/jour gonflerait le dépôt (recommandation de taille : 1 Go ✅).
- Déploiement par artefact Pages (`actions/deploy-pages`) : aucune écriture dans git ; la limite « 10 builds/heure » ne s'applique pas aux déploiements par workflow Actions ✅ ; site ≤ 1 Go, bande passante ~100 Go/mois (limite souple) ✅.
- Historique de tendances (V3+) : branche orpheline `data` écrasée (force-push) ou Release, jamais l'historique de `main`.

## Cron GitHub : réalité

- Intervalle minimal 5 min ✅ (`*/5 * * * *`), pas de garantie d'heure : retards de 5 à 30 min courants 🟡. D'où une cadence de 30 min qui tolère ces retards.
- Workflows planifiés désactivés après 60 jours sans activité dans un dépôt public ✅ : prévoir un commit de maintenance mensuel automatique de `update-recipes` ou un petit commit « keepalive » (voir [[risks]]).
- Minutes gratuites des runners standard en dépôt public ✅ ([[estimates]]).

### Mesure sur le dépôt réel (2026-12-06)

Entre 23 h 55 UTC le 5 décembre et 12 h 26 UTC le 6, une seule exécution planifiée a eu lieu (07 h 20) au lieu d'environ 24 attendues, alors que toutes les exécutions déclenchées par un push ont réussi. Le cron de GitHub est donc « au mieux » et, sur un dépôt neuf et peu actif, très irrégulier ✅ (mesure). Conséquence : le site ne peut pas compter sur un cycle de 30 minutes ; d'où l'actualisation à la demande depuis le navigateur ([[front]]). Pistes si le besoin persiste : déclencheur externe (demande un jeton, décision du propriétaire), plus d'activité dans le dépôt.

## Point d'attention : IP des runners

Les limites sont **par IP**. Les runners hébergés partagent des plages d'IP ; si d'autres projets frappent la même API depuis la même IP, des 429 apparaissent. Parade : gestion du 429 (attente jusqu'à `RateLimit-Reset`), reprise du cycle au point d'arrêt, données du cycle précédent conservées en cas d'échec. Voir [[risks]].
