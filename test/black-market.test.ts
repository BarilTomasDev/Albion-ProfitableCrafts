import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import type { PriceRow } from "../src/api/types.ts";
import {
  blackMarketRows,
  budgetPlan,
  expectedProfit,
  familyIds,
  marginLevel,
  sortRows,
  type BlackMarketParams,
} from "../src/calc/black-market.ts";
import { HistoryBook } from "../src/calc/liquidity.ts";
import { PriceBook } from "../src/calc/price-book.ts";
import type { CityBonuses } from "../src/recipes/bonuses.ts";
import { dumpId, withValue } from "../src/recipes/helpers.ts";
import type { CraftItem, Recipe } from "../src/recipes/types.ts";
import { buildBlackMarketData, type BlackMarketConfig } from "../src/site/black-market-data.ts";

const NOW = Date.UTC(2026, 11, 7, 20, 0, 0);
const hoursAgo = (h: number) => NOW - h * 3_600_000;

const close = (actual: number | null, expected: number, eps = 1e-6) =>
  assert.ok(actual !== null && Math.abs(actual - expected) < eps, `${actual} is not close to ${expected}`);

function row(itemId: string, city: string, prices: { sell?: number; buy?: number }, ageHours = 1, quality = 1): PriceRow {
  const sell = prices.sell ?? 0;
  const buy = prices.buy ?? 0;
  return {
    itemId,
    city,
    quality,
    sellMin: sell,
    sellMinDate: sell > 0 ? hoursAgo(ageHours) : null,
    sellMax: 0,
    sellMaxDate: null,
    buyMin: 0,
    buyMinDate: null,
    buyMax: buy,
    buyMaxDate: buy > 0 ? hoursAgo(ageHours) : null,
  };
}

/** A city whose return rate is exactly 15 %. */
const bonuses: CityBonuses = {
  Bridgewatch: { cluster: "2000", crafting: 0.15 / 0.85, refining: 0.18, categories: {} },
  Martlock: { cluster: "3004", crafting: 0.18, refining: 0.18, categories: { plate_armor: 0.15 } },
};

const artefactRecipe: Recipe = {
  silver: 0,
  time: 1,
  focus: 858,
  amount: 1,
  value: 448,
  inputs: [
    { id: "T4_METALBAR", count: 16 },
    { id: "T4_ARTEFACT_ARMOR_PLATE_HELL", count: 1, noReturn: true },
  ],
};

const demon: CraftItem = {
  id: "T4_ARMOR_PLATE_HELL",
  base: "T4_ARMOR_PLATE_HELL",
  tier: 4,
  enchant: 0,
  maxQuality: 5,
  craftingCategory: "plate_armor",
  shopCategory: "armors",
  shopSubCategory: "plate_armor",
  name: "Adept's Demon Armor",
  recipes: [artefactRecipe],
};

const params: BlackMarketParams = {
  craftCity: "Bridgewatch",
  premium: false,
  saleMode: "instant",
  quality: 1,
  focus: false,
  focusBonus: 0.59,
  stationFeePer100Nutrition: 0,
  stationFeePerCraft: 0,
  lossRate: 0,
  maxAgeHours: 24,
};

const market = (ageHours = 1): PriceRow[] => [
  row("T4_METALBAR", "Bridgewatch", { sell: 425 }, ageHours),
  row("T4_ARTEFACT_ARMOR_PLATE_HELL", "Bridgewatch", { sell: 2000 }, ageHours),
  row(demon.id, "Black Market", { buy: 14000, sell: 20000 }, ageHours),
];

const price = (rows: PriceRow[]) => new PriceBook(rows, NOW, Number.POSITIVE_INFINITY);
const compute = (rows: PriceRow[], over: Partial<BlackMarketParams> = {}, items = [demon]) =>
  blackMarketRows(items, price(rows), null, bonuses, { ...params, ...over });

test("reference case: Demon Armor sold straight to the Black Market without Premium", () => {
  const [line] = compute(market());
  assert.ok(line);
  close(line.cost.returnRate, 0.15);
  close(line.cost.total, 7780);
  close(line.cost.resources, 6800);
  close(line.cost.returned, 1020);
  close(line.cost.fixed, 2000);
  close(line.sale.net, 12880);
  close(line.profit, 5100);
  close(line.margin, 5100 / 7780);
  assert.equal(line.stale, false);
});

test("the artefact is never returned, whatever the return rate", () => {
  const [line] = compute(market(), { focus: true });
  assert.ok(line);
  const rate = line.cost.returnRate;
  close(rate, 1 - 1 / (1 + 0.15 / 0.85 + 0.59));
  close(line.cost.total, 6800 * (1 - rate) + 2000);
});

test("the city speciality adds to the base bonus", () => {
  const rows = [...market(), row("T4_METALBAR", "Martlock", { sell: 425 }), row("T4_ARTEFACT_ARMOR_PLATE_HELL", "Martlock", { sell: 2000 })];
  const [line] = compute(rows, { craftCity: "Martlock" });
  close(line?.cost.returnRate ?? null, 1 - 1 / 1.33);
});

test("Premium halves the tax, and a sell order uses the sell price with the listing fee", () => {
  close(compute(market(), { premium: true })[0]?.sale.net ?? null, 14000 * 0.96);
  const [order] = compute(market(), { saleMode: "order" });
  assert.equal(order?.sale.price, 20000);
  close(order?.sale.net ?? null, 20000 * (1 - 0.08 - 0.025));
  close(order?.sale.setupFee ?? null, 500);
});

test("station fee follows the item value and adds to the flat fee", () => {
  const [line] = compute(market(), { stationFeePer100Nutrition: 300, stationFeePerCraft: 10 });
  close(line?.cost.stationFee ?? null, 448 * 0.1125 * 3 + 10);
  close(line?.cost.total ?? null, 7780 + 448 * 0.1125 * 3 + 10);
});

test("expected profit takes the transport risk off both sides", () => {
  close(expectedProfit(5100, 7780, 0.1), 5100 * 0.9 - 778);
  close(compute(market(), { lossRate: 0.1 })[0]?.expectedProfit ?? null, 5100 * 0.9 - 778);
  close(compute(market())[0]?.expectedProfit ?? null, 5100);
});

test("quality selects the buy order, and an item limited to Normal keeps it", () => {
  const rows = [...market(), row(demon.id, "Black Market", { buy: 30000 }, 1, 4)];
  assert.equal(compute(rows, { quality: 4 })[0]?.sale.price, 30000);
  assert.equal(compute(rows, { quality: 2 })[0]?.sale.price, null);
  assert.equal(compute(rows, { quality: 4 }, [{ ...demon, maxQuality: 1 }])[0]?.sale.price, 14000);
});

test("an empty market keeps every row, without figures", () => {
  const empty = [row(demon.id, "Black Market", {}), row("T4_METALBAR", "Bridgewatch", {})];
  for (const rows of [[], empty]) {
    const [line] = compute(rows);
    assert.ok(line);
    assert.equal(line.sale.price, null);
    assert.equal(line.cost.total, null);
    assert.equal(line.profit, null);
    assert.equal(line.margin, null);
    assert.equal(line.expectedProfit, null);
    assert.equal(line.worstAgeHours, null);
    assert.equal(line.stale, false);
  }
});

test("a missing artefact price leaves the cost unknown but keeps the sale", () => {
  const [line] = compute(market().filter((r) => !r.itemId.includes("ARTEFACT")));
  assert.equal(line?.sale.price, 14000);
  assert.equal(line?.cost.total, null);
  assert.equal(line?.profit, null);
});

test("old prices are kept and marked", () => {
  const [line] = compute(market(30));
  close(line?.profit ?? null, 5100);
  assert.equal(line?.stale, true);
  assert.equal(compute(market(30), { maxAgeHours: 48 })[0]?.stale, false);
});

test("the cheapest fully priced recipe is used", () => {
  const token: Recipe = {
    ...artefactRecipe,
    inputs: [{ id: "T4_METALBAR", count: 16 }, { id: "T4_ARTEFACT_TOKEN_FAVOR_2", count: 1, noReturn: true }],
  };
  const item = { ...demon, recipes: [artefactRecipe, token] };
  const tokenPrice = row("T4_ARTEFACT_TOKEN_FAVOR_2", "Bridgewatch", { sell: 1500 });
  close(compute([...market(), tokenPrice], {}, [item])[0]?.cost.total ?? null, 7280);
  close(compute(market(), {}, [item])[0]?.cost.total ?? null, 7780);
  assert.deepEqual(familyIds([item]).ingredients, ["T4_ARTEFACT_ARMOR_PLATE_HELL", "T4_ARTEFACT_TOKEN_FAVOR_2", "T4_METALBAR"]);
});

test("volume comes from the Black Market history, for the chosen quality and for all of them", () => {
  const history = new HistoryBook([{ itemId: demon.id, location: "Black Market", quality: 2, data: [{ timestamp: hoursAgo(24), itemCount: 70, avgPrice: 14000 }] }], NOW);
  const [line] = blackMarketRows([demon], price(market()), history, bonuses, params);
  assert.equal(line?.volumePerDay, null);
  close(line?.totalVolumePerDay ?? null, 10);
  close(blackMarketRows([demon], price(market()), history, bonuses, { ...params, quality: 2 })[0]?.volumePerDay ?? null, 10);
});

test("rows without the sorted figure go last in both directions, stale ones after fresh ones", () => {
  const variant = (id: string): CraftItem => ({ ...demon, id, base: id, name: id });
  const items = [variant("A"), variant("B"), variant("C"), variant("D")];
  const rows = [
    ...market().slice(0, 2),
    row("A", "Black Market", { buy: 10000 }),
    row("B", "Black Market", { buy: 20000 }),
    row("D", "Black Market", { buy: 90000 }, 40),
  ];
  const computed = compute(rows, {}, items);
  assert.deepEqual(sortRows(computed, "margin", -1).map((r) => r.itemId), ["B", "A", "D", "C"]);
  assert.deepEqual(sortRows(computed, "margin", 1).map((r) => r.itemId), ["A", "B", "D", "C"]);
});

test("margin levels", () => {
  assert.equal(marginLevel(-0.01, 0.15), "negative");
  assert.equal(marginLevel(0, 0.15), "low");
  assert.equal(marginLevel(0.15, 0.15), "good");
});

test("a budget is shared equally and only buys whole crafts", () => {
  const [line] = compute(market(), { lossRate: 0.1 });
  const [unpriced] = compute([]);
  assert.ok(line && unpriced);
  const plan = budgetPlan([line, { ...line, itemId: "other" }, unpriced], 40000);
  assert.deepEqual(plan.lines.map((l) => l.quantity), [2, 2]);
  close(plan.cost, 4 * 7780);
  close(plan.profit, 4 * 5100);
  close(plan.expectedProfit, 4 * (5100 * 0.9 - 778));
  assert.deepEqual(budgetPlan([unpriced], 40000), { lines: [], cost: 0, profit: 0, expectedProfit: 0 });
});

test("enchanted resources take the value of their dump entry", () => {
  assert.equal(dumpId("T4_METALBAR_LEVEL2@2"), "T4_METALBAR_LEVEL2");
  assert.equal(dumpId("T4_ARMOR_PLATE_HELL@2"), "T4_ARMOR_PLATE_HELL@2");
  assert.equal(withValue(artefactRecipe, { T4_METALBAR: 16, T4_ARTEFACT_ARMOR_PLATE_HELL: 192 }).value, 448);
});

test("the page data covers enchanted and artefact equipment, with the settings of the repository", async () => {
  const config = JSON.parse(await readFile("data/black-market-config.json", "utf8")) as BlackMarketConfig;
  const enchanted: CraftItem = { ...demon, id: "T4_ARMOR_PLATE_HELL@1", enchant: 1 };
  const untradable: CraftItem = { ...demon, id: "X", recipes: [{ ...artefactRecipe, inputs: [{ id: "QUESTITEM_TOKEN", count: 1, untradable: true }] }] };
  const refined: CraftItem = { ...demon, id: "T4_METALBAR", shopCategory: "refinedresources" };
  const data = buildBlackMarketData(
    [demon, enchanted, untradable, refined, { ...demon, id: "T3", tier: 3 }],
    { T4_METALBAR: 16, T4_ARTEFACT_ARMOR_PLATE_HELL: 192 },
    { T4_METALBAR: "Steel Bar", UNUSED: "x" },
    bonuses,
    config,
  );
  assert.deepEqual(data.items.map((i) => i.id), [demon.id, enchanted.id]);
  assert.deepEqual(data.names, { T4_METALBAR: "Steel Bar" });
  assert.equal(data.items[0]?.recipes[0]?.value, 448);
  assert.ok(config.royalCities.includes(config.defaultCraftCity));
  assert.ok(!config.royalCities.includes("Caerleon"));
});
