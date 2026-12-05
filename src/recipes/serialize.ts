import type { RecipesFile } from "./types.ts";

/**
 * One item per line keeps the generated file compact while leaving
 * line-based diffs readable when the dumps change.
 */
export function serializeRecipes(file: RecipesFile): string {
  const head = JSON.stringify({ schema: file.schema, source: file.source, counts: file.counts });
  const items = file.items.map((i) => JSON.stringify(i)).join(",\n");
  return `${head.slice(0, -1)},"items":[\n${items}\n]}\n`;
}
