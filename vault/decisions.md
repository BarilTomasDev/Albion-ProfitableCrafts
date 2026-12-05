# Décisions

Retour à [[index]].

## Validées par le propriétaire (étape 1 close)

D1, D2 et D3 ci-dessous sont validées, avec la précision que West et East ne viennent qu'à la toute fin.

### D1 — Visibilité du dépôt : public

Condition de coût nul (voir [[estimates]]). Conséquences : code, vault et historique de commits sont publics ; aucune donnée sensible à y mettre.
Décision : **public**.

### D2 — Périmètre du MVP : Europe seul, T4–T8 sans enchantement ni artefact

Raisons : la couverture de prix West/East est très faible (voir [[api]], [[quality]]), l'architecture est de toute façon paramétrée par serveur, et cela divise le volume de requêtes par trois. West et East sont ajoutés en dernier (V7), une fois le produit abouti (voir [[roadmap]]).
Alternative : les 3 serveurs dès le MVP, avec des résultats majoritairement vides sur East.
Décision : **Europe seul pour le MVP**, West et East en dernier.

### D3 — Pile technique : TypeScript sur Node pour le pipeline et le front sans framework

Un seul langage pour le script d'extraction des recettes, le calcul, les tests et l'interface ; le calcul (formules partagées) peut aussi tourner dans le navigateur pour les paramètres utilisateur (Premium, retour, frais de station).
Alternative : Python pour le pipeline + JS pour le front (deux langages, formules dupliquées).
Décision : **TypeScript / Node, front statique sans framework lourd**.

## Décisions prises

- Le design du site passe par l'outil de conception visuelle choisi par le propriétaire, à la phase V1 après validation de ce plan ([[roadmap]]). Rien n'est conçu à l'étape 1.

## Décisions prises par défaut (modifiables)

- Calcul des routes **côté Actions** pour les valeurs de référence, recalcul **côté navigateur** pour les paramètres utilisateur ([[architecture]]).
- Aucune donnée de prix commitée dans l'historique git ; déploiement Pages par artefact ([[architecture]]).
- Cadence de mise à jour : toutes les 30 minutes ([[architecture]]).
- Qualité de vente supposée : Normal (1) en MVP ([[formulas]]).
- Le fichier racine de configuration éventuel reste hors du dépôt public (exclusion locale) si le propriétaire le souhaite.
