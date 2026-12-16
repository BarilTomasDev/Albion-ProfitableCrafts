import type { Recipe, RecipeInput } from "./types.ts";

/** Refined resources (planks, bars, leather, cloth, stone blocks) use the refining bonus of a city. */
export const isRefining = (item: { shopCategory: string }): boolean => item.shopCategory === "refinedresources";

export const isArtefactId =(id: string): boolean => id.includes("_ARTEFACT_");

/**
 * Name the dumps use for a market id: enchanted resources are listed as T4_METALBAR_LEVEL1,
 * while their market id carries the @1 suffix.
 */
export const dumpId = (id: string): string => id.replace(/(_LEVEL\d)@\d$/, "$1");

/** The game gives back part of an ingredient unless it is flagged as non-returnable. */
export const isReturnable = (input: RecipeInput): boolean => input.noReturn !== true;

/** A recipe can be priced only when every ingredient can be bought on the market. */
export const isTradableRecipe = (recipe: Recipe): boolean => recipe.inputs.every((i) => i.untradable !== true);

export const hasArtefact = (recipe: Recipe): boolean => recipe.inputs.some((i) => isArtefactId(i.id));

/** The recipe with the item value of what it consumes, when every ingredient has one. */
export function withValue(recipe: Recipe, values: Readonly<Record<string, number>>): Recipe {
  let sum = 0;
  for (const input of recipe.inputs) {
    const value = values[input.id];
    if (value === undefined) return recipe;
    sum += input.count * value;
  }
  return { ...recipe, value: sum };
}
