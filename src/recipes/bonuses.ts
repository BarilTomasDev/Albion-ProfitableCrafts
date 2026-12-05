export interface CityBonus {
  /** Zone identifier in the game data. */
  cluster: string;
  /** Base production bonus for crafting. */
  crafting: number;
  /** Base production bonus for refining. */
  refining: number;
  /** Extra bonus per crafting category (e.g. sword, plate_armor). */
  categories: Record<string, number>;
}

export type CityBonuses = Record<string, CityBonus>;

export interface WorldEntry {
  Index: string;
  UniqueName: string;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const numAttr = (o: unknown, key: string): number => {
  if (!isObj(o)) return 0;
  const n = Number(o[key]);
  return Number.isFinite(n) ? n : 0;
};

/** Builds the per-city bonus table from craftingmodifiers.json and world.json. */
export function extractCityBonuses(modifiers: unknown, world: readonly WorldEntry[]): CityBonuses {
  const root = isObj(modifiers) && isObj(modifiers["craftingmodifiers"]) ? modifiers["craftingmodifiers"] : null;
  if (!root) throw new Error("Unexpected crafting modifiers format");
  const names = new Map(world.map((w) => [w.Index, w.UniqueName]));

  const out: CityBonuses = {};
  for (const loc of list(root["craftinglocation"])) {
    if (!isObj(loc)) continue;
    const cluster = typeof loc["@clusterid"] === "string" ? loc["@clusterid"] : undefined;
    const city = cluster ? names.get(cluster) : undefined;
    if (!cluster || !city) continue;

    const categories: Record<string, number> = {};
    for (const m of list(loc["craftingmodifier"])) {
      if (!isObj(m) || typeof m["@name"] !== "string") continue;
      categories[m["@name"]] = numAttr(m, "@value");
    }
    out[city] = {
      cluster,
      crafting: numAttr(loc["craftingbonus"], "@value"),
      refining: numAttr(loc["refiningbonus"], "@value"),
      categories,
    };
  }
  return out;
}
