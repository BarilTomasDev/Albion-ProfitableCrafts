# Conventions du projet

Retour à [[index]].

## Documentation

- Pas de gros fichier de contexte : notes courtes et thématiques dans `/vault`, reliées par `[[note]]`.
- `index.md` est le point d'entrée. On ne lit que les notes utiles.
- Un fichier de configuration racine, s'il existe, ne contient que quelques lignes pointant vers `vault/index.md`.
- Toute valeur chiffrée porte son niveau de fiabilité (légende dans [[index]]) et sa source dans [[sources]].

## Code et dépôt

- Aucune mention d'IA, d'assistant ou d'outil de génération : ni dans le code, les commentaires, le front, le README, les métadonnées ou les messages de commit.
- Pas de trailer `Co-Authored-By`, pas de lien de session, pas de mention « generated with ».
- Commits au format conventionnel (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`), rédigés comme par un développeur.
- Aucun commit ni push sans accord explicite du propriétaire du dépôt.

## Design

- Les maquettes et assets issus de l'outil de conception sont intégrés comme du code maison : aucune mention d'outil dans les noms de fichiers, commentaires, métadonnées (SVG, PNG, `<meta>`, `<title>`) ni dans le HTML final.

## Réseau (obligatoire, voir [[api]])

- Toujours envoyer `Accept-Encoding: gzip` ; sans cela l'API limite à 1 requête par 5 minutes.
- Toujours respecter les 429 (attendre `RateLimit-Reset`), sous peine de bannissement de 5 minutes.
