import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { AlbionApiClient, RateLimitError } from "../src/api/client.ts";
import { chunkIds } from "../src/api/batch.ts";
import { defaultRateLimiter } from "../src/api/rate-limiter.ts";
import { isTradableRecipe } from "../src/recipes/helpers.ts";
import type { RecipesFile } from "../src/recipes/types.ts";

/**
 * Live check of the client against the real API: paced price requests over every id
 * found in data/recipes.json. Usage: npm run probe -- --requests 100 --server europe
 */
function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return (i >= 0 ? process.argv[i + 1] : undefined) ?? fallback;
}

const totalRequests = Number(arg("requests", "100"));
const server = arg("server", "europe") as "europe" | "west" | "east";
const locations = ["Black Market", "Bridgewatch", "Brecilien", "Caerleon", "Fort Sterling", "Lymhurst", "Martlock", "Thetford"];

const recipes = JSON.parse(await readFile(resolve("data/recipes.json"), "utf8")) as RecipesFile;
const ids = new Set<string>();
for (const item of recipes.items) {
  ids.add(item.id);
  for (const r of item.recipes) if (isTradableRecipe(r)) for (const i of r.inputs) ids.add(i.id);
}

const client = new AlbionApiClient({
  server,
  limiter: defaultRateLimiter(),
  onEvent: (e) => console.log(`[${e.type}]`, JSON.stringify(e)),
});

const declared = await client.readDeclaredLimits();
console.log("declared limits:", declared);

const fixed = `${client.baseUrl}/api/v2/stats/prices/?locations=${locations.map(encodeURIComponent).join(",")}&qualities=1`.length;
const chunks = chunkIds([...ids].sort(), fixed);
console.log(`${ids.size} ids, ${chunks.length} requests per full pass, target ${totalRequests} requests`);

const started = Date.now();
let rows = 0;
let withSell = 0;
try {
  for (let n = 0; n < totalRequests; n += 1) {
    const chunk = chunks[n % chunks.length] as string[];
    const result = await client.getPrices(chunk, { locations, qualities: [1] });
    rows += result.length;
    withSell += result.filter((r) => r.sellMin > 0).length;
    if ((n + 1) % 10 === 0) console.log(`${n + 1} requests, ${rows} rows, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  }
} catch (err) {
  if (err instanceof RateLimitError) console.error("stopped by the server:", err.message);
  else throw err;
}

const seconds = (Date.now() - started) / 1000;
console.log("done", { ...client.stats, rows, withSell, seconds: Number(seconds.toFixed(1)), perMinute: Number(((client.stats.requests / seconds) * 60).toFixed(1)) });
