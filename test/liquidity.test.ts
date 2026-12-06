import assert from "node:assert/strict";
import { test } from "node:test";
import type { HistorySeries } from "../src/api/types.ts";
import { HistoryBook, defaultLiquidityParams, isReliable, verifyRoutes, volumeGrade } from "../src/calc/liquidity.ts";
import type { Route } from "../src/calc/routes.ts";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 5, 22, 0, 0);
const dayStart = (daysAgo: number) => Math.floor(NOW / DAY) * DAY - daysAgo * DAY;

const close = (actual: number, expected: number, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < eps, `${actual} is not close to ${expected}`);

function series(itemId: string, location: string, points: [number, number, number][], quality = 1): HistorySeries {
  return {
    itemId,
    location,
    quality,
    data: points.map(([daysAgo, itemCount, avgPrice]) => ({ itemCount, avgPrice, timestamp: dayStart(daysAgo) })),
  };
}

function route(overrides: Partial<Route> = {}): Route {
  return {
    id: "T4_MAIN_SWORD|0|cheapest:Lymhurst|Lymhurst|Martlock",
    itemId: "T4_MAIN_SWORD",
    name: null,
    tier: 4,
    category: "sword",
    buyMode: "cheapest",
    buyCities: ["Lymhurst"],
    madeCities: [],
    craftCity: "Lymhurst",
    sellCity: "Martlock",
    sellMode: "order",
    stops: ["Lymhurst", "Martlock"],
    legs: 1,
    returnRate: 0.25,
    qualityBonus: 0,
    sellPrice: 3000,
    netRevenue: 2805,
    materialsCost: 1500,
    stationFee: 0,
    transportCost: 0,
    profit: 1305,
    margin: 0.87,
    materials: [],
    qualityMix: [{ quality: 1, share: 1, price: 3000, net: 2805, source: "own", ageHours: 1 }],
    pricedShare: 1,
    worstAgeHours: 1,
    confidence: "A",
    flags: [],
    ...overrides,
  };
}

test("history book averages the volume over the window and weights the price by volume", () => {
  const book = new HistoryBook(
    [series("A", "Martlock", [[0, 10, 1000], [1, 30, 2000], [2, 0, 5000], [10, 999, 9999]])],
    NOW,
  );
  const stats = book.get("A", "Martlock");
  assert.ok(stats);
  close(stats.volumePerDay, 40 / 7);
  close(stats.avgPrice ?? 0, (10 * 1000 + 30 * 2000) / 40);
  assert.equal(stats.activeDays, 2);
});

test("history book keeps other qualities apart and ignores unknown pairs", () => {
  const book = new HistoryBook([series("A", "Martlock", [[0, 70, 1000]], 2), series("A", "Martlock", [[0, 14, 900]], 1)], NOW);
  const stats = book.get("A", "Martlock");
  assert.ok(stats);
  close(stats.volumePerDay, 2);
  close(book.get("A", "Martlock", 2)?.volumePerDay ?? 0, 10);
  close(book.totalVolume("A", "Martlock"), 12);
  assert.equal(book.get("A", "Thetford"), null);
});

test("an item that trades only in other qualities is reported as such, not as missing", () => {
  const book = new HistoryBook([series("T4_MAIN_SWORD", "Martlock", [[0, 70, 3000], [1, 70, 3000], [2, 70, 3000]], 2)], NOW);
  const [r] = verifyRoutes([route()], book);
  assert.equal(r?.check.status, "other-qualities-only");
  assert.equal(isReliable(r!), false);
  close(r!.check.totalVolumePerDay, 30);
});

test("a liquid route at a normal price is reliable and keeps its profit", () => {
  const book = new HistoryBook([series("T4_MAIN_SWORD", "Martlock", [[0, 40, 3000], [1, 40, 3000], [2, 40, 3000], [3, 40, 3000]])], NOW);
  const [r] = verifyRoutes([route()], book);
  assert.ok(r);
  assert.equal(r.check.status, "ok");
  assert.equal(r.check.realisticQty, Math.floor(0.2 * (160 / 7)));
  close(r.check.anchoredProfit, 1305);
  assert.equal(isReliable(r), true);
  assert.equal(r.check.confidence, "B");
});

test("a price far above the weekly average is rejected as a spike", () => {
  const book = new HistoryBook([series("T4_MAIN_SWORD", "Martlock", [[0, 20, 1000], [1, 20, 1000], [2, 20, 1000]])], NOW);
  const [r] = verifyRoutes([route({ sellPrice: 3000 })], book);
  assert.equal(r?.check.status, "price-spike");
  assert.equal(isReliable(r!), false);
});

test("a moderate deviation is flagged and the profit is anchored on the average", () => {
  const book = new HistoryBook([series("T4_MAIN_SWORD", "Martlock", [[0, 20, 2300], [1, 20, 2300], [2, 20, 2300]])], NOW);
  const [r] = verifyRoutes([route({ sellPrice: 3000, netRevenue: 2805, profit: 1305 })], book);
  assert.equal(r?.check.status, "ok");
  assert.ok(r?.flags.includes("above-weekly-average"));
  close(r!.check.anchoredPrice, 2300);
  close(r!.check.anchoredProfit, 2805 * (2300 / 3000) - 1500);
});

test("missing, thin and illiquid histories are all excluded", () => {
  const none = verifyRoutes([route()], new HistoryBook([], NOW))[0];
  assert.equal(none?.check.status, "no-history");

  const thin = verifyRoutes([route()], new HistoryBook([series("T4_MAIN_SWORD", "Martlock", [[0, 500, 3000], [1, 500, 3000]])], NOW))[0];
  assert.equal(thin?.check.status, "thin-history");

  const illiquid = verifyRoutes([route()], new HistoryBook([series("T4_MAIN_SWORD", "Martlock", [[0, 3, 3000], [1, 3, 3000], [2, 3, 3000]])], NOW))[0];
  assert.equal(illiquid?.check.status, "illiquid");
});

test("confidence is the worse of the age grade and the volume grade", () => {
  assert.equal(volumeGrade(50), "A");
  assert.equal(volumeGrade(15), "B");
  assert.equal(volumeGrade(6), "C");
  const book = new HistoryBook([series("T4_MAIN_SWORD", "Martlock", [[0, 70, 3000], [1, 70, 3000], [2, 70, 3000]])], NOW);
  assert.equal(verifyRoutes([route({ confidence: "A" })], book)[0]?.check.confidence, "A");
  assert.equal(verifyRoutes([route({ confidence: "C" })], book)[0]?.check.confidence, "C");
});

test("default parameters match the documented starting values", () => {
  assert.equal(defaultLiquidityParams.minDailyVolume, 5);
  assert.equal(defaultLiquidityParams.shareOfVolume, 0.2);
});

test("every significant quality limits how many crafts the market can absorb", () => {
  const mixed = route({
    qualityMix: [
      { quality: 1, share: 0.5, price: 2000, net: 1870, source: "own", ageHours: 1 },
      { quality: 2, share: 0.5, price: 4000, net: 3740, source: "own", ageHours: 1 },
    ],
    sellPrice: 3000,
    netRevenue: 2805,
  });
  const book = new HistoryBook(
    [
      series("T4_MAIN_SWORD", "Martlock", [[0, 100, 2000], [1, 100, 2000], [2, 100, 2000]], 1),
      series("T4_MAIN_SWORD", "Martlock", [[0, 20, 4000], [1, 20, 4000], [2, 20, 4000]], 2),
    ],
    NOW,
  );
  const [r] = verifyRoutes([mixed], book);
  assert.equal(r?.check.status, "ok");
  // Good quality: 0.2 * 60 / 7 / 0.5 crafts per day is the tighter limit.
  assert.equal(r?.check.realisticQty, Math.floor((0.2 * (60 / 7)) / 0.5));
});

test("each quality is anchored on its own weekly average", () => {
  const mixed = route({
    qualityMix: [
      { quality: 1, share: 0.5, price: 2000, net: 1870, source: "own", ageHours: 1 },
      { quality: 2, share: 0.5, price: 4000, net: 3740, source: "own", ageHours: 1 },
    ],
    sellPrice: 3000,
    netRevenue: 2805,
    profit: 1305,
  });
  const book = new HistoryBook(
    [
      series("T4_MAIN_SWORD", "Martlock", [[0, 20, 2000], [1, 20, 2000], [2, 20, 2000]], 1),
      series("T4_MAIN_SWORD", "Martlock", [[0, 20, 3000], [1, 20, 3000], [2, 20, 3000]], 2),
    ],
    NOW,
  );
  const [r] = verifyRoutes([mixed], book);
  close(r!.check.anchoredPrice, 0.5 * 2000 + 0.5 * 3000);
  close(r!.check.anchoredProfit, 0.5 * 1870 + 0.5 * 3740 * (3000 / 4000) - 1500);
  assert.ok((r!.check.deviation ?? 0) > 0.3);
});

