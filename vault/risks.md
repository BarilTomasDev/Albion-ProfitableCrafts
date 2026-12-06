# Risques et points bloquants

Retour à [[index]]. Verdict : [[verdict]].

| # | Risque | Gravité | Probabilité | Parade |
|---|---|---|---|---|
| R1 | Prix absents ou périmés ; couverture de 16 à 37 % en Europe, très faible West/East ([[api]]) | haute | certaine | statut d'âge, exclusion, score de confiance ([[quality]]) ; avertissement serveurs |
| R2 | Frais de station : valeur d'item inconnue, tarif dépendant de la station ([[formulas]]) | moyenne | certaine | saisie utilisateur + calibrage en jeu avant V2 |
| R3 | Constante du Focus (+59 %) et coût Focus non officiels | moyenne | probable | paramètre éditable, calibrage en V4 |
| R4 | Limites API par IP partagée sur les runners GitHub ([[architecture]]) | haute | possible | pacing 40/min, backoff sur 429, reprise, test en conditions réelles dès V0 |
| R5 | Bannissement de 5 min si 429 ignorés | moyenne | évitable | respect strict de `RateLimit-Reset` |
| R6 | Limites ou schéma de l'API modifiés (la limite documentée est passée de 180 à 100 par minute) | moyenne | probable | client paramétré, lecture de la spec au démarrage, alerte sur échec |
| R7 | Cron GitHub : retards, pas de garantie ; désactivation après 60 jours d'inactivité ([[architecture]]) | moyenne | probable | cadence 30 min, commit périodique, déclenchement manuel |
| R8 | Changement du format des dumps ou des recettes après patch ([[data]]) | moyenne | probable | tests sur recettes de référence, workflow `update-recipes` en échec explicite |
| R9 | Décalage de contenu entre serveurs (East en retard) | faible | possible | recettes par serveur si nécessaire |
| R10 | Faux profits : annonces piège, faible volume ([[quality]]) | haute | certaine | comparaison à l'historique, filtre de liquidité |
| R11 | Sémantique de `item_count` non documentée ; volumes élevés sur les outils non vérifiés | moyenne | possible | validation sur items connus avant usage ; seuils réglables |
| R15 | Qualité obtenue au craft : modèle fondé sur des sources non officielles, lien entre spécialisation et bonus de qualité inconnu | moyenne | certaine | trois préréglages de bonus, à calibrer en jeu ; le résultat reste sensible au bonus choisi |
| R12 | Licence des dumps non précisée | faible | possible | citer la source, ne republier que des données dérivées compactes |
| R13 | Dépôt non public → coût hors zéro | haute | selon [[decisions]] D1 | dépôt public |
| R14 | Charge sur un service communautaire gratuit | éthique | si mal conçu | un seul client (les runners), gzip, cadence modérée |

## Points bloquants

Aucun point bloquant pour démarrer. Les points à lever avant les versions concernées : frais de station (R2, avant V2), Focus (R3, avant V4), sémantique de `item_count` (R11, avant V2).

## R16 — Cron GitHub irrégulier (mesuré 2026-12-06)

Une exécution planifiée en 12 h au lieu de 24. Impact : prix périmés sur le site. Parades en place : bandeau au-delà de 2 h et actualisation à la demande depuis le navigateur ([[front]]). Parade possible : déclencheur externe, qui demande un jeton GitHub (à décider par le propriétaire). Voir [[architecture]].

