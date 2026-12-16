import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { AlbionApiClient } from "../src/api/client.ts";
import { SELL_CITIES, refiningTable, scopeIds, selectScope } from "../src/calc/routes.ts";
import type { CityBonuses } from "../src/recipes/bonuses.ts";
import { withValue } from "../src/recipes/helpers.ts";
import type { CraftItem, RecipesFile } from "../src/recipes/types.ts";
import { buildBlackMarketData, type BlackMarketConfig } from "../src/site/black-market-data.ts";
import { encodeHistory, encodePrices, type Snapshot } from "../src/site/snapshot.ts";

/**
 * Fetches prices and one week of history for the first-version scope and writes the
 * snapshot the site computes from. Usage: node scripts/build-site-data.ts [--max-age 24]
 */
function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return (i >= 0 ? process.argv[i + 1] : undefined) ?? fallback;
}

const maxAgeHours = Number(arg("max-age", "24"));
const recipes = JSON.parse(await readFile(resolve("data/recipes.json"), "utf8")) as RecipesFile;
const bonuses = JSON.parse(await readFile(resolve("data/city-bonuses.json"), "utf8")) as CityBonuses;

const names = JSON.parse(await readFile(resolve("data/item-names.json"), "utf8")) as Record<string, string>;

const values = JSON.parse(await readFile(resolve("data/item-values.json"), "utf8")) as Record<string, number>;

const scope = selectScope(recipes.items);
const ids = new Set(scopeIds(scope));

// Keep each item with its in-scope recipes only.
const items = new Map<string, CraftItem>();

for (const { item, recipe } of scope) {
  const scoped = withValue(recipe, values);
  const known = items.get(item.id);
  if (known) known.recipes.push(scoped);
  else items.set(item.id, { ...item, recipes: [scoped] });
}

// History is fetched for the items the site ranks; the refining chain only needs prices.
const rankedIds = [...items.keys()].sort();

// Refined resources of every tier, so a route can craft an ingredient instead of buying it.
for (const item of refiningTable(recipes.items).values()) {
  ids.add(item.id);
  for (const recipe of item.recipes) for (const input of recipe.inputs) ids.add(input.id);
  if (items.has(item.id)) continue;
  items.set(item.id, { ...item, recipes: item.recipes.map((recipe) => withValue(recipe, values)) });
}

const scopeNames: Record<string, string> = {};
for (const item of items.values()) {
  for (const recipe of item.recipes) {
    for (const input of recipe.inputs) {
      const name = names[input.id];
      if (name) scopeNames[input.id] = name;
    }
  }
}

// Recipes of the Black Market page: no price here, the browser asks for the family it shows.
const config = JSON.parse(await readFile(resolve("data/black-market-config.json"), "utf8")) as BlackMarketConfig;
const blackMarket = buildBlackMarketData(recipes.items, values, names, bonuses, config);
await mkdir(resolve("site/data"), { recursive: true });
await writeFile(resolve("site/data/black-market.json"), JSON.stringify(blackMarket), "utf8");
console.log(`black market: ${blackMarket.items.length} items`);

const client = new AlbionApiClient({ server: "europe" });
const now = Date.now();
const rows = await client.getPrices([...ids].sort(), { locations: [...SELL_CITIES], qualities: [1, 2, 3, 4, 5] });
const weekAgo = new Date(now - 8 * 86_400_000).toISOString().slice(0, 10);
const series = await client.getHistory(rankedIds, { locations: [...SELL_CITIES], qualities: [1, 2, 3, 4, 5], timeScale: 24, date: weekAgo });

const fresh = rows.filter((r) => {
  const newest = Math.max(r.sellMinDate ?? 0, r.buyMaxDate ?? 0);
  return newest > 0 && (now - newest) / 3_600_000 <= maxAgeHours;
});

const snapshot: Snapshot = {
  version: 1,
  server: "europe",
  generatedAt: now,
  maxAgeHours,
  items: [...items.values()],
  bonuses,
  names: scopeNames,
  prices: encodePrices(fresh),
  history: encodeHistory(series),
};

await writeFile(resolve("site/data/snapshot.json"), JSON.stringify(snapshot), "utf8");
console.log(
  `snapshot: ${snapshot.items.length} items, ${snapshot.prices.length} prices, ${snapshot.history.length} history series; ${client.stats.requests} requests, ${client.stats.throttled} throttled`,
);
