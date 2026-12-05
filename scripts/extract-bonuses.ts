import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { extractCityBonuses, type WorldEntry } from "../src/recipes/bonuses.ts";

const RAW = "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master";

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return (i >= 0 ? process.argv[i + 1] : undefined) ?? fallback;
}

async function load(location: string): Promise<string> {
  if (/^https?:\/\//.test(location)) {
    const res = await fetch(location, { headers: { "Accept-Encoding": "gzip, deflate" } });
    if (!res.ok) throw new Error(`Download failed (${res.status}): ${location}`);
    return res.text();
  }
  return readFile(resolve(location), "utf8");
}

const [modifiersText, worldText] = await Promise.all([
  load(arg("modifiers", `${RAW}/craftingmodifiers.json`)),
  load(arg("world", `${RAW}/formatted/world.json`)),
]);
// Zones of the Roads of Avalon also carry bonuses but have no market; keep cities and rest towns.
const KEPT = new Set(["Thetford", "Lymhurst", "Bridgewatch", "Martlock", "Fort Sterling", "Caerleon", "Brecilien", "Arthur's Rest", "Merlyn's Rest", "Morgana's Rest"]);
const all = extractCityBonuses(JSON.parse(modifiersText), JSON.parse(worldText) as WorldEntry[]);
const bonuses = Object.fromEntries(Object.entries(all).filter(([city]) => KEPT.has(city)));

const outPath = resolve(arg("out", "data/city-bonuses.json"));
await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, `${JSON.stringify(bonuses, null, 1)}\n`, "utf8");
console.log(`city bonuses: ${Object.keys(bonuses).join(", ")}`);
console.log(`written: ${outPath}`);
