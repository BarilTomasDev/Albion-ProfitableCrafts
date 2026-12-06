import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { AlbionApiClient } from "../src/api/client.ts";
import { SELL_CITIES, scopeIds, selectScope } from "../src/calc/routes.ts";
import type { CityBonuses } from "../src/recipes/bonuses.ts";
import type { CraftItem, RecipesFile } from "../src/recipes/types.ts";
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

const scope = selectScope(recipes.items);
const ids = scopeIds(scope);

// Keep each item with its in-scope recipes only.
const items = new Map<string, CraftItem>();
for (const { item, recipe } of scope) {
  const known = items.get(item.id);
  if (known) known.recipes.push(recipe);
  else items.set(item.id, { ...item, recipes: [recipe] });
}

const scopeNames: Record<string, string> = {};
for (const { recipe } of scope) {
  for (const input of recipe.inputs) {
    const name = names[input.id];
    if (name) scopeNames[input.id] = name;
  }
}

const client = new AlbionApiClient({ server: "europe" });
const now = Date.now();
const rows = await client.getPrices(ids, { locations: [...SELL_CITIES], qualities: [1, 2, 3, 4, 5] });
const weekAgo = new Date(now - 8 * 86_400_000).toISOString().slice(0, 10);
const series = await client.getHistory([...items.keys()].sort(), { locations: [...SELL_CITIES], qualities: [1, 2, 3, 4, 5], timeScale: 24, date: weekAgo });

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

await mkdir(resolve("site/data"), { recursive: true });
await writeFile(resolve("site/data/snapshot.json"), JSON.stringify(snapshot), "utf8");
console.log(
  `snapshot: ${snapshot.items.length} items, ${snapshot.prices.length} prices, ${snapshot.history.length} history series; ${client.stats.requests} requests, ${client.stats.throttled} throttled`,
);
