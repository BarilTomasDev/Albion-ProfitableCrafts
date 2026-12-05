import assert from "node:assert/strict";
import { test } from "node:test";
import type { PriceRow } from "../src/api/types.ts";
import { PriceBook } from "../src/calc/price-book.ts";
import { qualityDistribution } from "../src/calc/quality.ts";
import { computeRoutes, defaultParams, selectScope, type Params } from "../src/calc/routes.ts";
import type { CityBonuses } from "../src/recipes/bonuses.ts";
import type { CraftItem } from "../src/recipes/types.ts";

const NOW = Date.UTC(2026, 11, 5, 22, 0, 0);

const close = (actual: number, expected: number, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < eps, `${actual} is not close to ${expected}`);

const row = (itemId: string, city: string, quality: number, sellMin: number): PriceRow => ({
  itemId,
  city,
  quality,
  sellMin,
  sellMinDate: NOW - 3_600_000,
  sellMax: 0,
  sellMaxDate: null,
  buyMin: 0,
  buyMinDate: null,
  buyMax: 0,
  buyMaxDate: null,
});

const bonuses: CityBonuses = { Lymhurst: { cluster: "1000", crafting: 0.18, refining: 0.18, categories: {} } };
const sword: CraftItem = {
  id: "T6_MAIN_SWORD",
  base: "T6_MAIN_SWORD",
  tier: 6,
  enchant: 0,
  maxQuality: 5,
  craftingCategory: "sword",
  shopCategory: "weapons",
  shopSubCategory: "sword",
  name: null,
  recipes: [{ silver: 0, time: 1, focus: 0, amount: 1, inputs: [{ id: "T6_METALBAR", count: 10 }] }],
};
const params: Params = { ...defaultParams, craftCities: ["Lymhurst"], buyCities: ["Lymhurst"], sellCities: ["Lymhurst"] };

test("without bonus the distribution is the base roll", () => {
  const d = qualityDistribution(0);
  close(d[0]!, 0.689);
  close(d[1]!, 0.25);
  close(d[4]!, 0.001);
});

test("distributions always sum to one and improve with the bonus", () => {
  let previousNormal = 1;
  for (const bonus of [0, 50, 100, 500, 1000, 1500]) {
    const d = qualityDistribution(bonus);
    close(
      d.reduce((a, b) => a + b, 0),
      1,
      1e-9,
    );
    assert.ok(d[0]! <= previousNormal);
    previousNormal = d[0]!;
  }
});

test("a bonus of 1000 points matches the published player estimates", () => {
  const d = qualityDistribution(1000);
  close(d[1]!, 0.4845, 0.02);
  close(d[2]!, 0.3756, 0.02);
  close(d[3]!, 0.111, 0.015);
  close(d[4]!, 0.0107, 0.005);
});

test("a fractional number of rolls mixes the two neighbouring distributions", () => {
  const a = qualityDistribution(100);
  const b = qualityDistribution(200);
  const mid = qualityDistribution(150);
  close(mid[0]!, 0.5 * a[0]! + 0.5 * b[0]!);
});

test("expected revenue follows the quality distribution", () => {
  const book = new PriceBook(
    [row("T6_METALBAR", "Lymhurst", 1, 100), row("T6_MAIN_SWORD", "Lymhurst", 1, 1000), row("T6_MAIN_SWORD", "Lymhurst", 2, 3000)],
    NOW,
    24,
  );
  const [none] = computeRoutes(selectScope([sword]), book, bonuses, { ...params, qualityBonus: 0 });
  const d0 = qualityDistribution(0);
  // Qualities 3 to 5 have no listing: they are valued at the Good price.
  close(none!.sellPrice, d0[0]! * 1000 + (1 - d0[0]!) * 3000);

  const [high] = computeRoutes(selectScope([sword]), book, bonuses, { ...params, qualityBonus: 1000 });
  assert.ok(high!.sellPrice > none!.sellPrice);
  assert.ok(high!.profit > none!.profit);
  assert.equal(high!.qualityMix.find((l) => l.quality === 3)?.source, "lower");
});

test("a quality never borrows the price of a higher quality", () => {
  const book = new PriceBook([row("T6_METALBAR", "Lymhurst", 1, 100), row("T6_MAIN_SWORD", "Lymhurst", 2, 3000)], NOW, 24);
  // Normal (69 % of crafts) has no listing and no lower quality exists: the route cannot be priced.
  assert.equal(computeRoutes(selectScope([sword]), book, bonuses, { ...params, qualityBonus: 0 }).length, 0);
  // With a high bonus most crafts are Good or better, so the Good listing is enough.
  const routes = computeRoutes(selectScope([sword]), book, bonuses, { ...params, qualityBonus: 1000 });
  assert.equal(routes.length, 1);
  assert.ok(routes[0]!.flags.includes("partly-unpriced"));
  assert.ok(routes[0]!.pricedShare > 0.95);
});

test("items without quality (tools) are always Normal whatever the bonus", () => {
  const tool: CraftItem = { ...sword, id: "T6_2H_TOOL_AXE", base: "T6_2H_TOOL_AXE", maxQuality: 1, craftingCategory: "tools" };
  const book = new PriceBook([row("T6_METALBAR", "Lymhurst", 1, 100), row("T6_2H_TOOL_AXE", "Lymhurst", 1, 2000)], NOW, 24);
  const [r] = computeRoutes(selectScope([tool]), book, bonuses, { ...params, qualityBonus: 1000 });
  assert.ok(r);
  assert.equal(r.qualityMix.length, 1);
  assert.equal(r.qualityMix[0]?.quality, 1);
  close(r.sellPrice, 2000);
  close(r.pricedShare, 1);
});

