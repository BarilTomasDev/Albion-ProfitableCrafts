import type { CityBonuses } from "../recipes/bonuses.ts";
import { isRefining, isTradableRecipe, withValue } from "../recipes/helpers.ts";
import type { CraftItem } from "../recipes/types.ts";

/** Editable settings of the Black Market page (data/black-market-config.json). */
export interface BlackMarketConfig {
  /** Cities offered for crafting. */
  royalCities: string[];
  /** Production bonus added by Focus, as a fraction. */
  focusBonus: number;
  /** Default limit beyond which a price is marked as stale. */
  maxAgeHours: number;
  /** Margins under this fraction are shown as low. */
  lowMargin: number;
  defaultFamily: string;
  defaultCraftCity: string;
}

/** Recipes and settings the page needs; prices are asked to the API by the browser. */
export interface BlackMarketData {
  version: 1;
  server: "europe";
  config: BlackMarketConfig;
  bonuses: CityBonuses;
  items: CraftItem[];
  /** Display names of the ingredients. */
  names: Record<string, string>;
}

/** Equipment of tiers 4 to 8, enchanted and artefact items included, with the recipes the market can supply. */
export function buildBlackMarketData(
  items: readonly CraftItem[],
  values: Readonly<Record<string, number>>,
  names: Readonly<Record<string, string>>,
  bonuses: CityBonuses,
  config: BlackMarketConfig,
): BlackMarketData {
  const kept: CraftItem[] = [];
  const used: Record<string, string> = {};
  for (const item of items) {
    if (isRefining(item) || item.craftingCategory === null || item.tier < 4 || item.tier > 8) continue;
    const recipes = item.recipes.filter(isTradableRecipe).map((recipe) => withValue(recipe, values));
    if (recipes.length === 0) continue;
    kept.push({ ...item, recipes });
    for (const recipe of recipes) {
      for (const input of recipe.inputs) {
        const name = names[input.id];
        if (name) used[input.id] = name;
      }
    }
  }
  return { version: 1, server: "europe", config, bonuses, items: kept, names: used };
}
