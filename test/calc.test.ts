import assert from "node:assert/strict";
import { test } from "node:test";
import type { PriceRow } from "../src/api/types.ts";
import { netInstantSale, netSellOrder, productionBonus, returnRate, stationFee } from "../src/calc/formulas.ts";
import { PriceBook } from "../src/calc/price-book.ts";
import { bestPerKey, compareScenarios } from "../src/calc/ranking.ts";
import { computeRoutes, confidenceFor, defaultParams, refiningTable, scopeIds, selectScope, type Params } from "../src/calc/routes.ts";
import { extractCityBonuses } from "../src/recipes/bonuses.ts";
import type { CityBonuses } from "../src/recipes/bonuses.ts";
import type { CraftItem } from "../src/recipes/types.ts";

const NOW = Date.UTC(2026, 11, 5, 22, 0, 0);
const hoursAgo = (h: number) => NOW - h * 3_600_000;

const close = (actual: number, expected: number, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < eps, `${actual} is not close to ${expected}`);

function row(itemId: string, city: string, sellMin: number, ageHours = 1, quality = 1): PriceRow {
  return {
    itemId,
    city,
    quality,
    sellMin,
    sellMinDate: sellMin > 0 ? hoursAgo(ageHours) : null,
    sellMax: 0,
    sellMaxDate: null,
    buyMin: 0,
    buyMinDate: null,
    buyMax: 0,
    buyMaxDate: null,
  };
}

const bonuses: CityBonuses = {
  Lymhurst: { cluster: "1000", crafting: 0.18, refining: 0.18, categories: { sword: 0.15 } },
  Martlock: { cluster: "3004", crafting: 0.18, refining: 0.18, categories: { axe: 0.15 } },
};

const sword: CraftItem = {
  id: "T4_MAIN_SWORD",
  base: "T4_MAIN_SWORD",
  tier: 4,
  enchant: 0,
  maxQuality: 5,
  craftingCategory: "sword",
  shopCategory: "weapons",
  shopSubCategory: "sword",
  name: "Adept's Broadsword",
  recipes: [
    {
      silver: 0,
      time: 1,
      focus: 1286,
      amount: 1,
      inputs: [
        { id: "T4_METALBAR", count: 16 },
        { id: "T4_LEATHER", count: 8 },
      ],
    },
  ],
};

const params: Params = { ...defaultParams, craftCities: ["Lymhurst"], buyCities: ["Lymhurst", "Martlock"], sellCities: ["Lymhurst", "Martlock"] };

test("return rate matches the published reference values", () => {
  close(returnRate(0.18), 0.1525, 1e-4);
  close(returnRate(0.33), 0.2481, 1e-4);
  close(returnRate(0.77), 0.435, 1e-3);
  close(returnRate(0.92), 0.4792, 1e-4);
  assert.equal(returnRate(0), 0);
});

test("sell order net revenue applies sales tax and setup fee", () => {
  close(netSellOrder(1000, true), 935);
  close(netSellOrder(1000, false), 895);
});

test("production bonus adds the category bonus only where the city specialises", () => {
  const lym = bonuses["Lymhurst"]!;
  close(productionBonus(lym, "sword"), 0.33);
  close(productionBonus(lym, "axe"), 0.18);
  close(productionBonus(lym, null), 0.18);
  close(productionBonus(lym, "sword", 0.1), 0.43);
});

test("extractCityBonuses names cities through the world table and skips unknown zones", () => {
  const modifiers = {
    craftingmodifiers: {
      craftinglocation: [
        {
          "@clusterid": "1000",
          refiningbonus: { "@value": "0.18" },
          craftingbonus: { "@value": "0.18" },
          craftingmodifier: [{ "@name": "sword", "@value": "0.15" }],
        },
        { "@clusterid": "9999", craftingbonus: { "@value": "0.18" } },
        { craftingbonus: { "@value": "0.18" } },
      ],
    },
  };
  const out = extractCityBonuses(modifiers, [{ Index: "1000", UniqueName: "Lymhurst" }]);
  assert.deepEqual(Object.keys(out), ["Lymhurst"]);
  assert.equal(out["Lymhurst"]?.categories["sword"], 0.15);
  assert.equal(out["Lymhurst"]?.crafting, 0.18);
});

test("price book keeps the lowest fresh quality-1 sell price", () => {
  const book = new PriceBook(
    [row("A", "Lymhurst", 500, 1), row("A", "Lymhurst", 450, 3), row("A", "Martlock", 400, 30), row("A", "Thetford", 100, 1, 2)],
    NOW,
    24,
  );
  assert.equal(book.sell("A", "Lymhurst")?.price, 450);
  assert.equal(book.sell("A", "Martlock"), null);
  assert.equal(book.sell("A", "Thetford"), null);
});

test("route profit follows the formula", () => {
  const book = new PriceBook(
    [row("T4_METALBAR", "Lymhurst", 100), row("T4_LEATHER", "Martlock", 50), row("T4_MAIN_SWORD", "Martlock", 3000)],
    NOW,
    24,
  );
  const routes = computeRoutes(selectScope([sword]), book, bonuses, params);
  assert.equal(routes.length, 1);
  const r = routes[0]!;
  assert.equal(r.craftCity, "Lymhurst");
  assert.equal(r.sellCity, "Martlock");
  close(r.returnRate, 1 - 1 / 1.33);
  const expectedCost = (16 * 100 + 8 * 50) * (1 / 1.33);
  close(r.materialsCost, expectedCost);
  close(r.netRevenue, 3000 * 0.935);
  close(r.profit, 3000 * 0.935 - expectedCost);
  assert.equal(r.confidence, "A");
  assert.deepEqual(r.materials.map((m) => m.city), ["Lymhurst", "Martlock"]);
});

test("station fee and silver cost reduce the profit", () => {
  const book = new PriceBook(
    [row("T4_METALBAR", "Lymhurst", 100), row("T4_LEATHER", "Lymhurst", 50), row("T4_MAIN_SWORD", "Lymhurst", 3000)],
    NOW,
    24,
  );
  const base = computeRoutes(selectScope([sword]), book, bonuses, params)[0]!;
  const withFee = computeRoutes(selectScope([sword]), book, bonuses, { ...params, stationFeePerCraft: 250 })[0]!;
  close(base.profit - withFee.profit, 250);
});

test("non-returnable inputs are paid in full", () => {
  const capeLike: CraftItem = {
    ...sword,
    id: "T4_BAG",
    base: "T4_BAG",
    craftingCategory: "bag",
    recipes: [{ silver: 0, time: 1, focus: 0, amount: 1, inputs: [{ id: "T4_CLOTH", count: 10 }, { id: "T4_SKILLBOOK_STANDARD", count: 1, noReturn: true }] }],
  };
  const book = new PriceBook(
    [row("T4_CLOTH", "Lymhurst", 100), row("T4_SKILLBOOK_STANDARD", "Lymhurst", 1000), row("T4_BAG", "Lymhurst", 5000)],
    NOW,
    24,
  );
  const r = computeRoutes(selectScope([capeLike]), book, bonuses, params)[0]!;
  const rate = 1 - 1 / 1.18;
  close(r.materialsCost, 10 * 100 * (1 - rate) + 1000);
});

test("a missing or stale material price removes the route", () => {
  const missing = new PriceBook([row("T4_METALBAR", "Lymhurst", 100), row("T4_MAIN_SWORD", "Lymhurst", 3000)], NOW, 24);
  assert.equal(computeRoutes(selectScope([sword]), missing, bonuses, params).length, 0);
  const stale = new PriceBook(
    [row("T4_METALBAR", "Lymhurst", 100), row("T4_LEATHER", "Lymhurst", 50, 30), row("T4_MAIN_SWORD", "Lymhurst", 3000)],
    NOW,
    24,
  );
  assert.equal(computeRoutes(selectScope([sword]), stale, bonuses, params).length, 0);
});

test("scope drops artefact recipes, untradable recipes, enchanted items and low tiers", () => {
  const artefact: CraftItem = { ...sword, id: "T4_ART", recipes: [{ ...sword.recipes[0]!, inputs: [{ id: "T4_ARTEFACT_X", count: 1, noReturn: true }] }] };
  const token: CraftItem = { ...sword, id: "T4_TOK", recipes: [{ ...sword.recipes[0]!, inputs: [{ id: "QUESTITEM_TOKEN_ROYAL_T4", count: 1, untradable: true }] }] };
  const enchanted: CraftItem = { ...sword, id: "T4_MAIN_SWORD@1", enchant: 1 };
  const low: CraftItem = { ...sword, id: "T3_MAIN_SWORD", tier: 3 };
  const scope = selectScope([sword, artefact, token, enchanted, low]);
  assert.deepEqual(scope.map((s) => s.item.id), ["T4_MAIN_SWORD"]);
  assert.deepEqual(scopeIds(scope), ["T4_LEATHER", "T4_MAIN_SWORD", "T4_METALBAR"]);
});

test("price outliers are flagged when an item has several city prices", () => {
  const book = new PriceBook(
    [
      row("T4_METALBAR", "Lymhurst", 100),
      row("T4_LEATHER", "Lymhurst", 50),
      row("T4_MAIN_SWORD", "Lymhurst", 3000),
      row("T4_MAIN_SWORD", "Martlock", 3100),
      row("T4_MAIN_SWORD", "Thetford", 99_000),
    ],
    NOW,
    24,
  );
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, sellCities: ["Lymhurst", "Martlock", "Thetford"] });
  const flagged = routes.filter((r) => r.flags.includes("price-outlier")).map((r) => r.sellCity);
  assert.deepEqual(flagged, ["Thetford"]);
});

test("confidence grades follow the age of the oldest price", () => {
  assert.equal(confidenceFor(0.5), "A");
  assert.equal(confidenceFor(4), "B");
  assert.equal(confidenceFor(10), "C");
});

const lym = (id: string, price: number) => row(id, "Lymhurst", price);
const mar = (id: string, price: number) => row(id, "Martlock", price);

test("every craft city and sell city is explored, and the return rate follows the craft city", () => {
  const book = new PriceBook([lym("T4_METALBAR", 100), lym("T4_LEATHER", 50), lym("T4_MAIN_SWORD", 3000), mar("T4_MAIN_SWORD", 3000)], NOW, 24);
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, craftCities: ["Lymhurst", "Martlock"] });
  assert.equal(routes.length, 4);
  const inLymhurst = routes.find((r) => r.craftCity === "Lymhurst" && r.sellCity === "Martlock")!;
  const inMartlock = routes.find((r) => r.craftCity === "Martlock" && r.sellCity === "Martlock")!;
  close(inLymhurst.returnRate, 1 - 1 / 1.33);
  close(inMartlock.returnRate, 1 - 1 / 1.18);
  assert.ok(inLymhurst.profit > inMartlock.profit);
  assert.equal(new Set(routes.map((r) => r.id)).size, 4);
});

test("single-city sourcing buys every ingredient in one city and skips cities missing an ingredient", () => {
  const book = new PriceBook(
    [lym("T4_METALBAR", 120), lym("T4_LEATHER", 60), mar("T4_METALBAR", 100), lym("T4_MAIN_SWORD", 3000)],
    NOW,
    24,
  );
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, sourcing: "single", sellCities: ["Lymhurst"] });
  assert.equal(routes.length, 1);
  assert.equal(routes[0]?.buyMode, "single");
  assert.deepEqual(routes[0]?.buyCities, ["Lymhurst"]);
  assert.ok(routes[0]!.materials.every((m) => m.city === "Lymhurst"));
  // Martlock sells the metal cheaper but not the leather, so the cheapest plan mixes cities.
  const cheapest = computeRoutes(selectScope([sword]), book, bonuses, { ...params, sourcing: "cheapest", sellCities: ["Lymhurst"] })[0]!;
  assert.deepEqual(cheapest.buyCities, ["Lymhurst", "Martlock"]);
  assert.ok(cheapest.materialsCost < routes[0]!.materialsCost);
});

test("both modes do not duplicate a plan that is already the cheapest one", () => {
  const book = new PriceBook([lym("T4_METALBAR", 100), lym("T4_LEATHER", 50), mar("T4_METALBAR", 200), mar("T4_LEATHER", 90), lym("T4_MAIN_SWORD", 3000)], NOW, 24);
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, sourcing: "both", sellCities: ["Lymhurst"] });
  assert.deepEqual(routes.map((r) => `${r.buyMode}:${r.buyCities.join("+")}`).sort(), ["cheapest:Lymhurst", "single:Martlock"]);
});

test("moves between cities are counted and transport cost is shared between the crafts of a trip", () => {
  const book = new PriceBook([lym("T4_METALBAR", 100), mar("T4_LEATHER", 50), lym("T4_MAIN_SWORD", 3000)], NOW, 24);
  const free = computeRoutes(selectScope([sword]), book, bonuses, { ...params, sellCities: ["Lymhurst"] })[0]!;
  assert.deepEqual(free.stops, ["Lymhurst", "Martlock"]);
  assert.equal(free.legs, 1);
  const paid = computeRoutes(selectScope([sword]), book, bonuses, { ...params, sellCities: ["Lymhurst"], transportCostPerLeg: 5000, craftsPerTrip: 50 })[0]!;
  close(paid.transportCost, 100);
  close(free.profit - paid.profit, 100);
});

test("a fixed leg limits the combinations", () => {
  const book = new PriceBook([lym("T4_METALBAR", 100), lym("T4_LEATHER", 50), mar("T4_METALBAR", 100), mar("T4_LEATHER", 50), lym("T4_MAIN_SWORD", 3000), mar("T4_MAIN_SWORD", 3000)], NOW, 24);
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, craftCities: ["Lymhurst", "Martlock"], sourcing: "both", buyCities: ["Martlock"], sellCities: ["Lymhurst"] });
  assert.ok(routes.length > 0);
  assert.ok(routes.every((r) => r.buyCities.join() === "Martlock" && r.sellCity === "Lymhurst"));
});

test("scenarios measure what moving between cities is worth", () => {
  const book = new PriceBook(
    [lym("T4_METALBAR", 100), mar("T4_LEATHER", 50), lym("T4_LEATHER", 80), mar("T4_METALBAR", 140), lym("T4_MAIN_SWORD", 3000), mar("T4_MAIN_SWORD", 3500)],
    NOW,
    24,
  );
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, craftCities: ["Lymhurst", "Martlock"], sourcing: "both", sellCities: ["Lymhurst", "Martlock"] });
  const results = compareScenarios(routes, (r) => r.profit);
  const byName = Object.fromEntries(results.map((r) => [r.name, r]));
  assert.equal(byName["free"]?.items, 1);
  assert.ok(byName["free"]!.total >= byName["one-buy-city"]!.total);
  assert.ok(byName["one-buy-city"]!.total >= byName["one-city"]!.total);
  assert.deepEqual(bestPerKey([1, 5, 3], () => "k", (n) => n).get("k"), 5);
});


function bid(itemId: string, city: string, buyMax: number, ageHours = 1, quality = 1): PriceRow {
  return { ...row(itemId, city, 0, ageHours, quality), buyMax, buyMaxDate: hoursAgo(ageHours) };
}

test("instant sale pays the sales tax only", () => {
  close(netInstantSale(1000, true), 960);
  close(netInstantSale(1000, false), 920);
});

test("the Black Market sells into buy orders, without listing fee, and counts as a stop in Caerleon", () => {
  const book = new PriceBook(
    [row("T4_METALBAR", "Lymhurst", 100), row("T4_LEATHER", "Lymhurst", 50), bid("T4_MAIN_SWORD", "Black Market", 4000), row("T4_MAIN_SWORD", "Black Market", 9000)],
    NOW,
    24,
  );
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, buyCities: ["Lymhurst"], sellCities: ["Black Market"] });
  assert.equal(routes.length, 1);
  const r = routes[0]!;
  assert.equal(r.sellMode, "instant");
  assert.equal(r.sellCity, "Black Market");
  close(r.netRevenue, 4000 * 0.96);
  assert.deepEqual(r.stops, ["Lymhurst", "Caerleon"]);
  assert.equal(r.legs, 1);
});

test("a stale or missing buy order removes the Black Market route", () => {
  const book = new PriceBook(
    [row("T4_METALBAR", "Lymhurst", 100), row("T4_LEATHER", "Lymhurst", 50), bid("T4_MAIN_SWORD", "Black Market", 4000, 30)],
    NOW,
    24,
  );
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, buyCities: ["Lymhurst"], sellCities: ["Black Market"] });
  assert.equal(routes.length, 0);
});

const feeBook = () =>
  new PriceBook([row("T4_METALBAR", "Lymhurst", 100), row("T4_LEATHER", "Lymhurst", 50), row("T4_MAIN_SWORD", "Martlock", 3000)], NOW, 24);
const valued = (value?: number): CraftItem => ({ ...sword, recipes: [{ ...sword.recipes[0]!, ...(value === undefined ? {} : { value }) }] });

test("station fee follows the nutrition the item value uses", () => {
  close(stationFee(384, 100), 43.2);
  close(stationFee(384, 0), 0);
});

test("the station fee is charged per craft from the item value and the fee rate", () => {
  const base = computeRoutes(selectScope([valued(384)]), feeBook(), bonuses, params)[0]!;
  const withFee = computeRoutes(selectScope([valued(384)]), feeBook(), bonuses, { ...params, stationFeePer100Nutrition: 100 })[0]!;
  close(withFee.stationFee, 43.2);
  close(base.profit - withFee.profit, 43.2);
});

test("a fee set for the crafting city overrides the general one", () => {
  const routes = computeRoutes(selectScope([valued(384)]), feeBook(), bonuses, {
    ...params,
    stationFeePer100Nutrition: 100,
    stationFeeByCity: { Lymhurst: 200 },
  });
  close(routes[0]!.stationFee, 86.4);
});

test("a recipe without an item value is flagged instead of charged", () => {
  const route = computeRoutes(selectScope([valued()]), feeBook(), bonuses, { ...params, stationFeePer100Nutrition: 100 })[0]!;
  close(route.stationFee, 0);
  assert.ok(route.flags.includes("station-fee-unknown"));
});

test("the flat fee and the nutrition fee add up", () => {
  const route = computeRoutes(selectScope([valued(384)]), feeBook(), bonuses, { ...params, stationFeePerCraft: 10, stationFeePer100Nutrition: 100 })[0]!;
  close(route.stationFee, 53.2);
});

const planks: CraftItem = {
  id: "T4_PLANKS",
  base: "T4_PLANKS",
  tier: 4,
  enchant: 0,
  maxQuality: 1,
  craftingCategory: "wood",
  shopCategory: "refinedresources",
  shopSubCategory: "planks",
  name: "Pine Planks",
  recipes: [
    {
      value: 16,
      silver: 0,
      time: 0.04,
      focus: 54,
      amount: 1,
      inputs: [
        { id: "T4_WOOD", count: 2 },
        { id: "T3_PLANKS", count: 1 },
      ],
    },
  ],
};

test("refining uses the refining base bonus and the raw resource specialisation", () => {
  const fortSterling = { cluster: "4000", crafting: 0.18, refining: 0.3, categories: { wood: 0.4 } };
  close(productionBonus(fortSterling, "wood", 0, true), 0.7);
  close(productionBonus(fortSterling, "wood", 0, false), 0.58);
  close(productionBonus(fortSterling, "ore", 0, true), 0.3);
});

test("a planks route returns 36.7 percent in Fort Sterling and pays the measured station fee", () => {
  const bonusTable: CityBonuses = {
    "Fort Sterling": { cluster: "4000", crafting: 0.18, refining: 0.18, categories: { wood: 0.4 } },
    Lymhurst: { cluster: "1000", crafting: 0.18, refining: 0.18, categories: { fiber: 0.4 } },
  };
  const book = new PriceBook(
    [row("T4_WOOD", "Lymhurst", 94), row("T3_PLANKS", "Lymhurst", 194), row("T4_PLANKS", "Lymhurst", 333)],
    NOW,
    24,
  );
  const routeParams: Params = {
    ...defaultParams,
    craftCities: ["Fort Sterling", "Lymhurst"],
    buyCities: ["Lymhurst"],
    sellCities: ["Lymhurst"],
    stationFeePer100Nutrition: 300,
  };
  const routes = computeRoutes([{ item: planks, recipe: planks.recipes[0] as CraftItem["recipes"][number] }], book, bonusTable, routeParams);
  const inFortSterling = routes.find((r) => r.craftCity === "Fort Sterling");
  const inLymhurst = routes.find((r) => r.craftCity === "Lymhurst");
  assert.ok(inFortSterling && inLymhurst);
  close(inFortSterling.returnRate, 1 - 1 / 1.58, 1e-9);
  close(inLymhurst.returnRate, 1 - 1 / 1.18, 1e-9);
  // 100 crafts cost 540 silver at 300 per 100 nutrition (measured in game).
  close(inFortSterling.stationFee, 5.4, 1e-9);
  close(inFortSterling.materialsCost, (2 * 94 + 194) * (1 - inFortSterling.returnRate), 1e-9);
  close(inFortSterling.netRevenue, 333 * 0.935, 1e-9);
  assert.ok(inFortSterling.profit > inLymhurst.profit);
  assert.equal(inFortSterling.qualityMix.length, 1);
});

const refine = (id: string, tier: number, inputs: { id: string; count: number }[]): CraftItem => ({
  id,
  base: id,
  tier,
  enchant: 0,
  maxQuality: 1,
  craftingCategory: "wood",
  shopCategory: "refinedresources",
  shopSubCategory: "planks",
  name: id,
  recipes: [{ value: 16, silver: 0, time: 0.04, focus: 54, amount: 1, inputs }],
});

const chainItems = [
  refine("T5_PLANKS", 5, [
    { id: "T5_WOOD", count: 3 },
    { id: "T4_PLANKS", count: 1 },
  ]),
  refine("T4_PLANKS", 4, [
    { id: "T4_WOOD", count: 2 },
    { id: "T3_PLANKS", count: 1 },
  ]),
  refine("T3_PLANKS", 3, [
    { id: "T3_WOOD", count: 2 },
    { id: "T2_PLANKS", count: 1 },
  ]),
  refine("T2_PLANKS", 2, [{ id: "T2_WOOD", count: 1 }]),
];
const chainBonuses: CityBonuses = { "Fort Sterling": { cluster: "4000", crafting: 0.18, refining: 0.18, categories: { wood: 0.4 } } };
const chainBook = () =>
  new PriceBook(
    [
      row("T5_WOOD", "Lymhurst", 100),
      row("T4_PLANKS", "Lymhurst", 500),
      row("T4_WOOD", "Lymhurst", 50),
      row("T3_PLANKS", "Lymhurst", 400),
      row("T3_WOOD", "Lymhurst", 20),
      row("T2_PLANKS", "Lymhurst", 300),
      row("T2_WOOD", "Lymhurst", 10),
      row("T5_PLANKS", "Lymhurst", 1500),
    ],
    NOW,
    24,
  );
const chainParams = (maxDepth: number): Params => ({
  ...defaultParams,
  craftCities: ["Fort Sterling"],
  buyCities: ["Lymhurst"],
  sellCities: ["Lymhurst"],
  sourcing: "cheapest",
  maxDepth,
});
const topRecipe = (depth: number) => {
  const target = chainItems[0] as CraftItem;
  return computeRoutes([{ item: target, recipe: target.recipes[0] as CraftItem["recipes"][number] }], chainBook(), chainBonuses, chainParams(depth), refiningTable(chainItems));
};

test("with no depth every ingredient is bought, however dear", () => {
  const [route] = topRecipe(0);
  assert.ok(route);
  const rate = 1 - 1 / 1.58;
  close(route.materialsCost, (3 * 100 + 500) * (1 - rate), 1e-9);
  assert.ok(route.materials.every((m) => !m.via));
});

test("one level crafts the dear plank from wood and the plank below", () => {
  const [route] = topRecipe(1);
  assert.ok(route);
  const rate = 1 - 1 / 1.58;
  const plank = route.materials.find((m) => m.id === "T4_PLANKS");
  assert.ok(plank?.via);
  assert.equal(plank.city, "Fort Sterling");
  // 2 wood at 50 plus the plank below at 400, with the return given back.
  close(plank.unitPrice, (2 * 50 + 400) * (1 - rate), 1e-9);
  close(route.materialsCost, (3 * 100 + plank.unitPrice) * (1 - rate), 1e-9);
  assert.deepEqual(route.buyCities, ["Lymhurst"]);
  assert.ok(route.stops.includes("Fort Sterling"));
});

test("deeper levels keep replacing a dear ingredient while crafting stays cheaper", () => {
  const rate = 1 - 1 / 1.58;
  const one = topRecipe(1)[0];
  const two = topRecipe(2)[0];
  const three = topRecipe(3)[0];
  assert.ok(one && two && three);
  const t3Direct = 400;
  const t3Made = (2 * 20 + 300) * (1 - rate);
  assert.ok(t3Made < t3Direct);
  assert.ok(two.materialsCost < one.materialsCost);
  const plank = two.materials.find((m) => m.id === "T4_PLANKS");
  const below = plank?.via?.steps.find((m) => m.id === "T3_PLANKS");
  assert.ok(below?.via);
  close(below.unitPrice, t3Made, 1e-9);
  // The third level makes the plank below from its own wood.
  const deepest = three.materials.find((m) => m.id === "T4_PLANKS")?.via?.steps.find((m) => m.id === "T3_PLANKS")?.via?.steps.find((m) => m.id === "T2_PLANKS");
  assert.ok(deepest?.via);
  close(deepest.unitPrice, 10 * (1 - rate), 1e-9);
});

test("a resource is bought when crafting it costs more", () => {
  const book = new PriceBook(
    [row("T5_WOOD", "Lymhurst", 100), row("T4_PLANKS", "Lymhurst", 60), row("T4_WOOD", "Lymhurst", 50), row("T3_PLANKS", "Lymhurst", 400), row("T5_PLANKS", "Lymhurst", 1500)],
    NOW,
    24,
  );
  const target = chainItems[0] as CraftItem;
  const [route] = computeRoutes([{ item: target, recipe: target.recipes[0] as CraftItem["recipes"][number] }], book, chainBonuses, chainParams(3), refiningTable(chainItems));
  assert.ok(route);
  assert.ok(route.materials.every((m) => !m.via));
});

test("a chain without a price for its leaf is not offered", () => {
  const book = new PriceBook([row("T5_WOOD", "Lymhurst", 100), row("T5_PLANKS", "Lymhurst", 1500)], NOW, 24);
  const target = chainItems[0] as CraftItem;
  const routes = computeRoutes([{ item: target, recipe: target.recipes[0] as CraftItem["recipes"][number] }], book, chainBonuses, chainParams(3), refiningTable(chainItems));
  assert.equal(routes.length, 0);
});

test("the refining table keeps every tier and merges recipes without artefacts", () => {
  const table = refiningTable([...chainItems, sword]);
  assert.deepEqual([...table.keys()].sort(), ["T2_PLANKS", "T3_PLANKS", "T4_PLANKS", "T5_PLANKS"]);
});

test("buying in a single city can still craft an ingredient from wood bought in that same city", () => {
  const target = chainItems[0] as CraftItem;
  const routes = computeRoutes(
    [{ item: target, recipe: target.recipes[0] as CraftItem["recipes"][number] }],
    chainBook(),
    chainBonuses,
    { ...chainParams(1), sourcing: "single" },
    refiningTable(chainItems),
  );
  const [route] = routes;
  assert.ok(route);
  assert.equal(route.buyMode, "single");
  assert.deepEqual(route.buyCities, ["Lymhurst"]);
  assert.ok(route.materials.some((m) => m.via));
});

test("a route lists the cities where ingredients are crafted before the final craft", () => {
  const target = chainItems[0] as CraftItem;
  const book = chainBook();
  const table = refiningTable(chainItems);
  const cities: CityBonuses = {
    ...chainBonuses,
    Lymhurst: { cluster: "1000", crafting: 0.18, refining: 0.18, categories: {} },
  };
  const routes = computeRoutes(
    [{ item: target, recipe: target.recipes[0] as CraftItem["recipes"][number] }],
    book,
    cities,
    { ...chainParams(1), craftCities: ["Fort Sterling", "Lymhurst"] },
    table,
  );
  const inLymhurst = routes.find((r) => r.craftCity === "Lymhurst");
  const inFortSterling = routes.find((r) => r.craftCity === "Fort Sterling");
  assert.ok(inLymhurst && inFortSterling);
  assert.deepEqual(inLymhurst.madeCities, ["Fort Sterling"]);
  assert.ok(inLymhurst.stops.includes("Fort Sterling"));
  // Crafting the final item where the ingredient is made adds no separate stop.
  assert.deepEqual(inFortSterling.madeCities, []);
});
