# Estimations de temps, coût et maintenance

Retour à [[index]]. Versions : [[roadmap]].

## Temps de développement (une personne, jours effectifs)

| Version | Jours | Remarque |
|---|---|---|
| V0 Fondations | 2 à 3 | extracteur de recettes, client API robuste |
| V1 MVP | 7 à 11 | moteur de calcul, conception visuelle (1 à 2 j), UI tableau, workflow, tests de référence |
| V2 Black Market, volume, enchantements | 5 à 7 | historique, score, recettes `_LEVEL` |
| V3 Artefacts | 3 à 4 | recettes multiples, non-retour |
| V4 Focus | 3 à 4 | + calibrage en jeu |
| V5 Journaux | 4 à 6 | dépend de sources à trouver |
| V6 Alertes | 3 à 5 | |
| V7 West / East | 2 à 3 | paramétrage ; la qualité reste limitée par les données |

MVP utilisable (V0 + V1) : ~9 à 14 jours. Estimations hors temps de calibrage en jeu, que seul le joueur peut faire.

## Coût : objectif 0 €

| Poste | Coût | Condition |
|---|---|---|
| Hébergement GitHub Pages | 0 € | site ≤ 1 Go ✅, bande passante ~100 Go/mois (limite souple) ✅ |
| Runners GitHub Actions standard | 0 € | **dépôt public** ✅ (runners standard gratuits en dépôt public ; les larges runners sont payants) |
| API de prix | 0 € | gratuite ; don au projet optionnel |
| Dumps du jeu | 0 € | dépôt public, licence non précisée ❌ |
| Domaine personnalisé | optionnel | non requis (`github.io`) |

Consommation Actions estimée : 48 cycles/jour × ~6 min ≈ 4,8 h/jour ≈ 145 h/mois : gratuit en dépôt public. En dépôt privé, le quota gratuit serait dépassé ([[decisions]], D1).

## Maintenance

| Tâche | Fréquence | Effort |
|---|---|---|
| Mise à jour des dumps (nouvelles recettes, items) | toutes les 2 à 4 semaines, automatisée | ~15 min si le schéma ne change pas |
| Changement de schéma des dumps | rare, lors de grosses mises à jour | 0,5 à 2 jours |
| Changement de l'API (limites, champs) | imprévisible ; la limite a déjà changé entre deux versions de la documentation | 0,5 jour |
| Reprise des workflows désactivés après 60 jours d'inactivité | prévenu par un commit périodique | quasi nul |
| Révision des taxes et bonus après patch | à chaque patch notable | ~1 h |
| Suivi des seuils de qualité des données | mensuel au début | ~1 h |

Maintenance courante estimée : 1 à 3 h par mois, plus des pointes lors des patchs majeurs.
