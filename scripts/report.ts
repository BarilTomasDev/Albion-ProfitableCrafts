import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { AlbionApiClient } from "../src/api/client.ts";
import { HistoryBook, isReliable, verifyRoutes, type VerifiedRoute } from "../src/calc/liquidity.ts";
import { PriceBook } from "../src/calc/price-book.ts";
import { bestPerKey, compareScenarios } from "../src/calc/ranking.ts";
import { QUALITY_BONUS_PRESETS } from "../src/calc/quality.ts";
import { SELL_CITIES, computeRoutes, defaultParams, scopeIds, selectScope } from "../src/calc/routes.ts";
import type { CityBonuses } from "../src/recipes/bonuses.ts";
import type { RecipesFile } from "../src/recipes/types.ts";

/**
 * Prices the first-version scope on live data, with and without a crafting quality bonus,
 * and prints how many routes survive the volume checks.
 * Usage: npm run report -- [--no-premium] [--max-age 24]
 */
function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return (i >= 0 ? process.argv[i + 1] : undefined) ?? fallback;
}

const premium = !process.argv.includes("--no-premium");
const maxAge = Number(arg("max-age", "24"));

const recipes = JSON.parse(await readFile(resolve("data/recipes.json"), "utf8")) as RecipesFile;
const bonuses = JSON.parse(await readFile(resolve("data/city-bonuses.json"), "utf8")) as CityBonuses;

const scope = selectScope(recipes.items);
const ids = scopeIds(scope);
console.log(`scope: ${scope.length} recipes, ${ids.length} ids to price`);

const client = new AlbionApiClient({ server: "europe" });
const now = Date.now();
const rows = await client.getPrices(ids, { locations: [...SELL_CITIES], qualities: [1, 2, 3, 4, 5] });
console.log(`api: ${client.stats.requests} requests, ${rows.length} rows, ${client.stats.throttled} throttled`);
const book = new PriceBook(rows, now, maxAge);

const presets = Object.entries(QUALITY_BONUS_PRESETS);
const perPreset = presets.map(([name, qualityBonus]) => ({
  name,
  qualityBonus,
  routes: computeRoutes(scope, book, bonuses, { ...defaultParams, premium, qualityBonus, sourcing: "both" }),
}));

// One history request set for every item that is profitable under any preset.
const profitable = perPreset.flatMap((p) => p.routes.filter((r) => r.profit > 0));
const candidates = [...new Set(profitable.map((r) => r.itemId))].sort();
const sellCities = [...new Set(profitable.map((r) => r.sellCity))].sort();
const weekAgo = new Date(now - 8 * 86_400_000).toISOString().slice(0, 10);
const series = await client.getHistory(candidates, { locations: sellCities, qualities: [1, 2, 3, 4, 5], timeScale: 24, date: weekAgo });
console.log(`history: ${candidates.length} items, ${series.length} series; ${client.stats.requests} requests in total\n`);
const history = new HistoryBook(series, now);

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (n: number, d: number) => (d === 0 ? "0%" : `${((100 * n) / d).toFixed(1)}%`);
const itemCount = new Set(scope.map((s) => s.item.id)).size;
const all: Record<string, VerifiedRoute[]> = {};


for (const { name, qualityBonus, routes } of perPreset) {
  const positive = routes.filter((r) => r.profit > 0);
  const verified = verifyRoutes(positive, history);
  all[name] = [...bestPerKey(verified.filter(isReliable), (r) => r.itemId, (r) => r.check.realisticProfit).values()];
  const status: Record<string, number> = {};
  for (const r of verified) status[r.check.status] = (status[r.check.status] ?? 0) + 1;
  const reliable = verified.filter(isReliable);
  const byCategory: Record<string, number> = {};
  for (const r of reliable) byCategory[r.category ?? "?"] = (byCategory[r.category ?? "?"] ?? 0) + 1;
  const routable = new Set(routes.map((r) => r.itemId)).size;

  console.log(`=== quality bonus ${qualityBonus} (${name}) ===`);
  console.log(`routable items: ${routable}/${itemCount} (${pct(routable, itemCount)}); route combinations: ${routes.length}; profitable: ${positive.length}`);
  console.log("status of profitable routes:", JSON.stringify(status));
  console.log(`reliable: ${reliable.length} ; by category: ${JSON.stringify(byCategory)}`);

  const score = (r: VerifiedRoute) => r.check.realisticProfit;
  console.log("  value of moving between cities (reliable routes, best realistic profit per item, summed):");
  for (const s of compareScenarios(reliable, score)) {
    console.log(`    ${s.name.padEnd(20)} ${String(s.items).padStart(3)} items  ${fmt(s.total).padStart(11)}  (${s.description})`);
  }

  const bestPerItem = [...bestPerKey(reliable, (r) => r.itemId, score).values()].sort((a, b) => score(b) - score(a)).slice(0, 8);
  console.log("  best plan per item:");
  for (const r of bestPerItem) {
    console.log(
      `    ${r.itemId.padEnd(24)} buy ${r.buyCities.join("+").padEnd(24)} craft ${r.craftCity.padEnd(13)} sell ${r.sellCity.padEnd(13)} legs ${r.legs} profit/craft ${fmt(r.check.anchoredProfit).padStart(8)} crafts/day ${String(r.check.realisticQty).padStart(3)} ${r.check.confidence}`,
    );
  }
  console.log("");
}

await mkdir(resolve(".cache"), { recursive: true });
await writeFile(resolve(".cache/europe-routes.json"), JSON.stringify({ generatedAt: now, premium, routes: all }), "utf8");
console.log("full result written to .cache/europe-routes.json");
