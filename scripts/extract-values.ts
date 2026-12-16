import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dumpId } from "../src/recipes/helpers.ts";
import type { RecipesFile } from "../src/recipes/types.ts";

/**
 * Writes the item value of every ingredient used by the recipes to data/item-values.json.
 * The value drives the station fee (nutrition used = value x 0.1125).
 * Usage: node scripts/extract-values.ts [--items <path or url>]
 */
const RAW = "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/items.json";
const i = process.argv.indexOf("--items");
const location = (i >= 0 ? process.argv[i + 1] : undefined) ?? RAW;

const text = /^https?:\/\//.test(location)
  ? await fetch(location, { headers: { "Accept-Encoding": "gzip, deflate" } }).then((r) => {
      if (!r.ok) throw new Error(`Download failed (${r.status}): ${location}`);
      return r.text();
    })
  : await readFile(resolve(location), "utf8");

/** Every object that names an item and carries an @itemvalue, wherever it is nested. */
const values = new Map<string, number>();
function walk(node: unknown): void {
  if (Array.isArray(node)) {
    for (const child of node) walk(child);
    return;
  }
  if (node === null || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  const id = record["@uniquename"];
  const value = Number(record["@itemvalue"]);
  if (typeof id === "string" && Number.isFinite(value) && value > 0 && !values.has(id)) values.set(id, value);
  for (const child of Object.values(record)) walk(child);
}
walk(JSON.parse(text));

const recipes = JSON.parse(await readFile(resolve("data/recipes.json"), "utf8")) as RecipesFile;
const byId = new Map(recipes.items.map((item) => [item.id, item]));

/**
 * Value of an ingredient: the dump value when it has one, otherwise the sum of the values of
 * its own first recipe (equipment used as an ingredient carries no @itemvalue). The second case
 * is an assumption, counted apart in the output.
 */
let derived = 0;
function valueOf(id: string, seen: Set<string> = new Set()): number | undefined {
  const known = values.get(id) ?? values.get(dumpId(id));
  if (known !== undefined) return known;
  const recipe = byId.get(id)?.recipes[0];
  if (!recipe || seen.has(id)) return undefined;
  seen.add(id);
  let sum = 0;
  for (const input of recipe.inputs) {
    const v = valueOf(input.id, seen);
    if (v === undefined) return undefined;
    sum += input.count * v;
  }
  values.set(id, sum);
  derived += 1;
  return sum;
}

const out: Record<string, number> = {};
let missing = 0;
for (const item of recipes.items) {
  for (const recipe of item.recipes) {
    for (const input of recipe.inputs) {
      const value = valueOf(input.id);
      if (value !== undefined) out[input.id] = value;
      else if (out[input.id] === undefined) missing += 1;
    }
  }
}

const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(resolve("data/item-values.json"), `${JSON.stringify(sorted, null, 1)}\n`, "utf8");
console.log(`values: ${Object.keys(sorted).length} ingredients with a value (${derived} derived from their recipe), ${missing} without`);
