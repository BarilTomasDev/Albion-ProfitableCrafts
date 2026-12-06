import assert from "node:assert/strict";
import { test } from "node:test";
import type { HistorySeries, PriceRow } from "../src/api/types.ts";
import { decodeHistory, decodePrices, encodeHistory, encodePrices } from "../src/site/snapshot.ts";

const row = (over: Partial<PriceRow>): PriceRow => ({
  itemId: "T4_PLANKS",
  city: "Lymhurst",
  quality: 1,
  sellMin: 0,
  sellMinDate: null,
  sellMax: 0,
  sellMaxDate: null,
  buyMin: 0,
  buyMinDate: null,
  buyMax: 0,
  buyMaxDate: null,
  ...over,
});

test("prices keep the fields the engine reads through an encode and decode round trip", () => {
  const rows = [row({ sellMin: 250, sellMinDate: 1_000, buyMax: 200, buyMaxDate: 2_000 })];
  const back = decodePrices(encodePrices(rows));
  assert.equal(back.length, 1);
  assert.equal(back[0]?.sellMin, 250);
  assert.equal(back[0]?.sellMinDate, 1_000);
  assert.equal(back[0]?.buyMax, 200);
  assert.equal(back[0]?.buyMaxDate, 2_000);
});

test("rows without any usable price are dropped, and a missing date comes back as null", () => {
  const rows = [row({}), row({ sellMin: 100, sellMinDate: null }), row({ buyMax: 90, buyMaxDate: 5 })];
  const encoded = encodePrices(rows);
  assert.equal(encoded.length, 1);
  const [only] = decodePrices(encoded);
  assert.equal(only?.sellMinDate, null);
  assert.equal(only?.buyMaxDate, 5);
});

test("history series survive the round trip and empty series are dropped", () => {
  const series: HistorySeries[] = [
    { itemId: "T4_BAG", location: "Martlock", quality: 2, data: [{ timestamp: 10, itemCount: 7, avgPrice: 1234 }] },
    { itemId: "T4_BAG", location: "Martlock", quality: 3, data: [] },
  ];
  const back = decodeHistory(encodeHistory(series));
  assert.equal(back.length, 1);
  assert.deepEqual(back[0], series[0]);
});
