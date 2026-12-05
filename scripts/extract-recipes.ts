import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { extractCraftItems, parseItemNames } from "../src/recipes/extract.ts";
import { serializeRecipes } from "../src/recipes/serialize.ts";
import type { RecipesFile, RecipesSource } from "../src/recipes/types.ts";

const REPO = "ao-data/ao-bin-dumps";
const RAW = `https://raw.githubusercontent.com/${REPO}/master`;

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v ?? fallback;
}

async function load(location: string): Promise<string> {
  if (/^https?:\/\//.test(location)) {
    const res = await fetch(location, { headers: { "Accept-Encoding": "gzip, deflate" } });
    if (!res.ok) throw new Error(`Download failed (${res.status}): ${location}`);
    return res.text();
  }
  return readFile(resolve(location), "utf8");
}

/** Last commit touching items.json, so the output only changes when the dumps do. */
async function readSource(): Promise<RecipesSource> {
  const fallback: RecipesSource = { repo: REPO, sha: "unknown", date: null };
  try {
    const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
    const token = process.env["GITHUB_TOKEN"];
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/repos/${REPO}/commits?path=items.json&per_page=1`, { headers });
    if (!res.ok) return fallback;
    const data = (await res.json()) as { sha?: string; commit?: { committer?: { date?: string } } }[];
    const first = data[0];
    return { repo: REPO, sha: first?.sha ?? "unknown", date: first?.commit?.committer?.date ?? null };
  } catch {
    return fallback;
  }
}

const itemsPath = arg("items", `${RAW}/items.json`);
const namesPath = arg("names", `${RAW}/formatted/items.txt`);
const outPath = resolve(arg("out", "data/recipes.json"));

const [itemsText, namesText, source] = await Promise.all([load(itemsPath), load(namesPath), readSource()]);
const { items, counts } = extractCraftItems(JSON.parse(itemsText), { names: parseItemNames(namesText) });

const file: RecipesFile = { schema: 1, source, counts, items };
await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, serializeRecipes(file), "utf8");

console.log(`recipes: ${counts.items} items (${counts.baseItems} base, ${counts.variants - counts.skippedVariants} enchanted), ${counts.recipes} recipes`);
console.log(`with artefact: ${counts.withArtefact}, with untradable input: ${counts.withUntradableInput}, skipped variants: ${counts.skippedVariants}`);
console.log(`source: ${source.sha.slice(0, 10)} ${source.date ?? ""}`);
console.log(`written: ${outPath}`);
