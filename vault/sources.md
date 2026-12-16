# Sources

Retour à [[index]]. Consultées le 2026-12-05.

## Officielles ou données du jeu ✅

- Documentation et spec de l'API, par serveur : <https://europe.albion-online-data.com/api-docs> et <https://europe.albion-online-data.com/api/v2/swagger_doc> (limites, compression, 4096 caractères, endpoints, paramètres).
- Page API du projet : <https://europe.albion-online-data.com/api> (hôtes, lieux par défaut, liens vers les dumps).
- Dumps : <https://github.com/ao-data/ao-bin-dumps> (`items.json`, `craftingmodifiers.json`, `formatted/world.json`, `formatted/items.json`).
- Facturation GitHub Actions : <https://docs.github.com/en/billing/concepts/product-billing/github-actions> (runners standard gratuits en dépôt public).
- Annonce tarifaire GitHub : <https://github.blog/changelog/2025-12-16-coming-soon-simpler-pricing-and-a-better-experience-for-github-actions/> (usage en dépôt public reste gratuit).
- Limites GitHub Pages : <https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits> (1 Go, 100 Go/mois souple, 10 builds/h hors workflow Actions).
- Valeurs d'item des ressources enchantées : `items.json` des dumps, consulté le 2026-12-07.
- Wiki officiel, taxes de marché : <https://wiki.albiononline.com/wiki/Marketplace> (résumé obtenu par recherche ; page non ouvrable en direct, erreur 403).

## Tierces 🟡

- Retour de ressources et Focus : <https://albionmarket.gg/guides/best-refining-city-setup>, <https://heaven-guardian.com/albion-online-refining-guide/>, <https://stabbedup.blogspot.com/2017/08/albion-online-crafting-guide.html>.
- Frais de station (note de patch relayée) : <https://devtrackers.gg/albion/p/510446ae-usage-fee-and-crafting-changes-lands-awakened-update>.
- Formule du coût Focus (projet communautaire) : <https://github-redirect.dependabot.com/tleytek/Albion-Tools-Alternate>.
- Cron GitHub, retards et désactivation après 60 jours : <https://github.com/orgs/community/discussions/185355>, <https://github.com/efrecon/gh-action-keepalive>.

- Chances de qualité au craft : <https://wiki.albiononline.com/wiki/Quality> (non ouvrable en direct), <https://albionfreemarket.com/articles/view/how-crafting-quality-chances-work-in-albion-online>, discussion de joueurs sur la spécialisation : <https://forum.albiononline.com/index.php/Thread/219744-Review-of-the-crafting-system-and-the-influence-of-the-spec-on-the-final-product/?pageNo=2>.

## Non trouvé ou non vérifié ❌

- Lien entre niveau de spécialisation et points de bonus de qualité.

- Formule de la valeur d'item (frais de station).
- Constante du Focus dans une source officielle.
- Sémantique exacte de `item_count` dans l'historique.
- Traitement exact des frais pour la vente instantanée au Black Market.
- Licence des dumps.
- Si les 304 comptent dans les limites de l'API ; si la limite est commune aux trois hôtes.
- Prise en charge des lieux « Rest » par l'API.
