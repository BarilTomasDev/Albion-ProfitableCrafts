import type { Route } from "./routes.ts";

/** Keeps, for each key, the route with the highest score. */
export function bestPerKey<T>(routes: readonly T[], key: (r: T) => string, score: (r: T) => number): Map<string, T> {
  const best = new Map<string, T>();
  for (const r of routes) {
    const k = key(r);
    const current = best.get(k);
    if (!current || score(r) > score(current)) best.set(k, r);
  }
  return best;
}

export interface Scenario {
  name: string;
  description: string;
  match: (route: Route) => boolean;
}

/** Ways of limiting how much a crafter moves around, from unconstrained to staying in one city. */
export const SCENARIOS: readonly Scenario[] = [
  { name: "free", description: "any buy, craft and sell cities", match: () => true },
  {
    name: "one-buy-city",
    description: "all materials from a single city",
    match: (r) => r.buyCities.length === 1,
  },
  {
    name: "buy-where-you-craft",
    description: "materials bought in the crafting city",
    match: (r) => r.buyCities.length === 1 && r.buyCities[0] === r.craftCity,
  },
  {
    name: "one-city",
    description: "buy, craft and sell in the same city",
    match: (r) => r.stops.length === 1,
  },
];

export interface ScenarioResult {
  name: string;
  description: string;
  /** Items that have at least one route in the scenario. */
  items: number;
  /** Sum over items of the best score reached. */
  total: number;
}

/** Best score per item inside each scenario, to measure what moving between cities is worth. */
export function compareScenarios<T extends Route>(routes: readonly T[], score: (r: T) => number, scenarios: readonly Scenario[] = SCENARIOS): ScenarioResult[] {
  return scenarios.map((s) => {
    const best = bestPerKey(routes.filter(s.match), (r) => r.itemId, score);
    let total = 0;
    for (const r of best.values()) total += score(r);
    return { name: s.name, description: s.description, items: best.size, total };
  });
}
