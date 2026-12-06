import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseItemNames } from "../src/recipes/extract.ts";
import type { RecipesFile } from "../src/recipes/types.ts";

/**
 * Writes the display name of every ingredient used by the recipes to data/item-names.json.
 * Usage: node scripts/extract-names.ts [--names <path or url>]
 */
const RAW = "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.txt";
const i = process.argv.indexOf("--names");
const location = (i >= 0 ? process.argv[i + 1] : undefined) ?? RAW;

const text = /^https?:\/\//.test(location)
  ? await fetch(location, { headers: { "Accept-Encoding": "gzip, deflate" } }).then((r) => {
      if (!r.ok) throw new Error(`Download failed (${r.status}): ${location}`);
      return r.text();
    })
  : await readFile(resolve(location), "utf8");

const names = parseItemNames(text);
const recipes = JSON.parse(await readFile(resolve("data/recipes.json"), "utf8")) as RecipesFile;

const out: Record<string, string> = {};
let missing = 0;
for (const item of recipes.items) {
  for (const recipe of item.recipes) {
    for (const input of recipe.inputs) {
      if (out[input.id]) continue;
      const name = names.get(input.id);
      if (name) out[input.id] = name;
      else missing += 1;
    }
  }
}

const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(resolve("data/item-names.json"), `${JSON.stringify(sorted, null, 1)}\n`, "utf8");
console.log(`names: ${Object.keys(sorted).length} ingredients named, ${missing} without a name`);
