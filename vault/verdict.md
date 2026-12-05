# Verdict

Retour à [[index]].

## RÉALISABLE SOUS CONDITIONS

Le projet est techniquement faisable à coût nul : les données de recettes et de bonus de villes sont officielles et à jour, l'API de prix est gratuite, accepte le CORS et supporte le volume nécessaire. Le point faible n'est pas la technique mais la qualité des données de prix et quelques formules non confirmées.

## Conditions

1. **Dépôt public.** Les minutes de runners standard sont gratuites uniquement pour les dépôts publics (voir [[estimates]]).
2. **Architecture : GitHub Actions planifiée + JSON statiques déployés sur Pages**, jamais d'appels API massifs depuis le navigateur (voir [[architecture]]).
3. **Client API discipliné** : gzip, pacing sous les limites, gestion des 429 (voir [[api]]).
4. **Europe d'abord, West et East en dernier** ([[roadmap]], V7).
5. **Données présentées comme indicatives** : âge du prix, volume et score de confiance affichés sur chaque route (voir [[quality]]). Les serveurs West et East ont une couverture très faible, mesurée.
6. **Formules non confirmées rendues paramétrables** : frais de station, constante du Focus, bonus quotidiens (voir [[formulas]]). Elles sont étiquetées et calibrables, jamais présentées comme certaines.

## Ce qui est solide

- Recettes, ressources, temps et coût Focus de base : dumps du jeu ✅
- Bonus de crafting par ville et par catégorie : dumps du jeu ✅
- Taxes de marché 2,5 % / 8 % / 4 % Premium ✅ (wiki officiel, via extrait de recherche)
- Limites API, URL de 4096 caractères, CORS `*` ✅ (documentation officielle + mesure)

## Ce qui est fragile

- Un prix n'est valide que s'il a été uploadé par un joueur dans les dernières 24 h ; au-delà il est renvoyé à 0 (observé).
- Sur 1 255 routes calculées en Europe, 359 sont rentables mais seulement 41 reposent sur des prix de moins de 6 h ([[quality]]) : sans filtre de volume, le classement serait trompeur.
- Frais de station : valeur d'item absente des dumps ❌
- Constante Focus (+59 %) dérivée, non officielle 🟡
