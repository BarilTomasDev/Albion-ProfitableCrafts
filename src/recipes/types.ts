export interface RecipeInput {
  /** Market identifier, enchantment suffix included (e.g. T4_PLANKS_LEVEL1@1). */
  id: string;
  count: number;
  /** Present when the game never returns this ingredient (artefacts, base cape, tokens). */
  noReturn?: true;
  /** Present for quest and faction tokens that cannot be bought on the market. */
  untradable?: true;
}

export interface Recipe {
  /** Item value of what the craft consumes, when every ingredient has one. Drives the station fee. */
  value?: number;
  silver: number;
  /** Craft time in hours, as stored in the dumps. */
  time: number;
  /** Base focus cost, before any efficiency reduction. */
  focus: number;
  /** Items produced by one craft. */
  amount: number;
  inputs: RecipeInput[];
}

export interface CraftItem {
  /** Market identifier (e.g. T4_MAIN_SWORD@1). */
  id: string;
  /** Identifier without enchantment suffix. */
  base: string;
  tier: number;
  enchant: number;
  /** Highest quality the item can reach: 1 for tools, which are always Normal. */
  maxQuality: number;
  craftingCategory: string | null;
  shopCategory: string;
  shopSubCategory: string | null;
  name: string | null;
  recipes: Recipe[];
}

export interface RecipesSource {
  repo: string;
  sha: string;
  date: string | null;
}

export interface RecipesCounts {
  baseItems: number;
  variants: number;
  skippedVariants: number;
  items: number;
  recipes: number;
  withArtefact: number;
  withUntradableInput: number;
}

export interface RecipesFile {
  schema: 1;
  source: RecipesSource;
  counts: RecipesCounts;
  items: CraftItem[];
}
