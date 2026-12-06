import type { Recipe, RecipeInput } from "./types.ts";

/** Refined resources (planks, bars, leather, cloth, stone blocks) use the refining bonus of a city. */
export const isRefining = (item: { shopCategory: string }): boolean => item.shopCategory === "refinedresources";

export const isArtefactId =(id: string): boolean => id.includes("_ARTEFACT_");

/** The game gives back part of an ingredient unless it is flagged as non-returnable. */
export const isReturnable = (input: RecipeInput): boolean => input.noReturn !== true;

/** A recipe can be priced only when every ingredient can be bought on the market. */
export const isTradableRecipe = (recipe: Recipe): boolean => recipe.inputs.every((i) => i.untradable !== true);

export const hasArtefact = (recipe: Recipe): boolean => recipe.inputs.some((i) => isArtefactId(i.id));
