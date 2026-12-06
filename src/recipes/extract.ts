import { hasArtefact, isTradableRecipe } from "./helpers.ts";
import type { CraftItem, Recipe, RecipeInput, RecipesCounts } from "./types.ts";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const str = (o: Obj, k: string): string | undefined => {
  const v = o[k];
  return typeof v === "string" ? v : undefined;
};
const num = (o: Obj, k: string, fallback = 0): number => {
  const s = str(o, k);
  if (s === undefined || s === "") return fallback;
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
};

/** Dump sections that hold craftable gear. */
const GEAR_SECTIONS = ["equipmentitem", "weapon"] as const;

export const DEFAULT_SHOP_CATEGORIES: readonly string[] = [
  "weapons",
  "armors",
  "head",
  "shoes",
  "capes",
  "offhands",
  "bags",
  "gathering",
];

const EXCLUDED_ID = /_(TEST|NONTRADABLE|UNIQUE)/;
const UNTRADABLE_INPUT = /QUESTITEM_|FACTION_[A-Z]+_TOKEN|UNIQUE_CONSUMABLE/;

/** Shop sub-category the dumps give to planks, metal bars, leather, cloth and stone blocks. */
export const REFINED_SHOP_CATEGORY = "refinedresources";

export interface ExtractOptions {
  names?: ReadonlyMap<string, string>;
  minTier?: number;
  maxTier?: number;
  shopCategories?: readonly string[];
  /** Also extract refined resources (planks, bars, leather, cloth, stone blocks). On by default. */
  refined?: boolean;
  /** Lowest tier of refined resources: their recipes start from tier 2, and a refining chain needs them all. */
  refinedMinTier?: number;
}

export interface ExtractResult {
  items: CraftItem[];
  counts: RecipesCounts;
}

function parseInput(raw: unknown): RecipeInput | null {
  if (!isObj(raw)) return null;
  const name = str(raw, "@uniquename");
  if (!name) return null;
  const level = num(raw, "@enchantmentlevel");
  const id = level > 0 ? `${name}@${level}` : name;
  const input: RecipeInput = { id, count: num(raw, "@count") };
  if (str(raw, "@maxreturnamount") === "0") input.noReturn = true;
  if (UNTRADABLE_INPUT.test(name)) input.untradable = true;
  return input;
}

function parseRecipes(requirements: unknown): Recipe[] {
  const out: Recipe[] = [];
  for (const entry of list(requirements)) {
    if (!isObj(entry)) continue;
    const inputs = list(entry["craftresource"])
      .map(parseInput)
      .filter((i): i is RecipeInput => i !== null);
    if (inputs.length === 0) continue;
    out.push({
      silver: num(entry, "@silver"),
      time: num(entry, "@time"),
      focus: num(entry, "@craftingfocus"),
      amount: num(entry, "@amountcrafted", 1),
      inputs,
    });
  }
  return out;
}

/** Extracts craftable gear (tiers 3 to 8 by default) from the parsed items dump. */
export function extractCraftItems(dump: unknown, options: ExtractOptions = {}): ExtractResult {
  const minTier = options.minTier ?? 3;
  const maxTier = options.maxTier ?? 8;
  const categories = new Set(options.shopCategories ?? DEFAULT_SHOP_CATEGORIES);
  const names = options.names;

  const root = isObj(dump) && isObj(dump["items"]) ? dump["items"] : null;
  if (!root) throw new Error("Unexpected dump format: missing top-level 'items' object");

  const counts: RecipesCounts = {
    baseItems: 0,
    variants: 0,
    skippedVariants: 0,
    items: 0,
    recipes: 0,
    withArtefact: 0,
    withUntradableInput: 0,
  };
  const items: CraftItem[] = [];

  const push = (item: CraftItem) => {
    items.push(item);
    counts.items += 1;
    counts.recipes += item.recipes.length;
    if (item.recipes.some(hasArtefact)) counts.withArtefact += 1;
    if (item.recipes.some((r) => !isTradableRecipe(r))) counts.withUntradableInput += 1;
  };

  for (const section of GEAR_SECTIONS) {
    for (const raw of list(root[section])) {
      if (!isObj(raw)) continue;
      const base = str(raw, "@uniquename");
      const shopCategory = str(raw, "@shopcategory");
      const tier = num(raw, "@tier", -1);
      if (!base || !shopCategory || !categories.has(shopCategory)) continue;
      if (tier < minTier || tier > maxTier || EXCLUDED_ID.test(base)) continue;
      if (raw["craftingrequirements"] === undefined) continue;

      const baseRecipes = parseRecipes(raw["craftingrequirements"]);
      if (baseRecipes.length === 0) continue;
      counts.baseItems += 1;

      const common = {
        base,
        tier,
        maxQuality: num(raw, "@maxqualitylevel", 5),
        craftingCategory: str(raw, "@craftingcategory") ?? null,
        shopCategory,
        shopSubCategory: str(raw, "@shopsubcategory1") ?? null,
      };
      push({ id: base, enchant: 0, name: names?.get(base) ?? null, recipes: baseRecipes, ...common });

      const enchantments = isObj(raw["enchantments"]) ? list(raw["enchantments"]["enchantment"]) : [];
      for (const e of enchantments) {
        if (!isObj(e)) continue;
        const level = num(e, "@enchantmentlevel");
        if (level < 1) continue;
        counts.variants += 1;
        const recipes = parseRecipes(e["craftingrequirements"]);
        if (recipes.length === 0) {
          counts.skippedVariants += 1;
          continue;
        }
        const id = `${base}@${level}`;
        push({ id, enchant: level, name: names?.get(id) ?? names?.get(base) ?? null, recipes, ...common });
      }
    }
  }

  if (options.refined ?? true) {
    for (const raw of list(root["simpleitem"])) {
      if (!isObj(raw) || str(raw, "@shopsubcategory1") !== REFINED_SHOP_CATEGORY) continue;
      const base = str(raw, "@uniquename");
      const tier = num(raw, "@tier", -1);
      if (!base || tier < (options.refinedMinTier ?? 2) || tier > maxTier || EXCLUDED_ID.test(base)) continue;
      // Enchanted resources are separate entries with their own market id; not covered yet.
      if (/_LEVEL\d/.test(base)) continue;
      const recipes = parseRecipes(raw["craftingrequirements"]);
      if (recipes.length === 0) continue;
      counts.baseItems += 1;
      push({
        id: base,
        base,
        tier,
        enchant: 0,
        // Resources have no quality: every craft ends Normal.
        maxQuality: 1,
        craftingCategory: str(raw, "@craftingcategory") ?? null,
        shopCategory: REFINED_SHOP_CATEGORY,
        shopSubCategory: str(raw, "@shopsubcategory2") ?? null,
        name: names?.get(base) ?? null,
        recipes,
      });
    }
  }

  items.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { items, counts };
}

/** Parses formatted/items.txt lines such as "  4: T4_MAIN_SWORD   : Adept's Broadsword". */
export function parseItemNames(text: string): Map<string, string> {
  const names = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*\d+:\s+(\S+)\s*:\s*(.+?)\s*$/.exec(line);
    if (m && m[1] && m[2]) names.set(m[1], m[2]);
  }
  return names;
}
