import type { HistorySeries, PriceRow } from "../api/types.ts";
import type { CityBonuses } from "../recipes/bonuses.ts";
import type { CraftItem } from "../recipes/types.ts";

/** Compact price row: item, city, quality, lowest sell, its date (0 when absent), highest buy, its date. */
export type PriceTuple = [string, string, number, number, number, number, number];
/** Compact history series: item, city, quality, then [timestamp, item count, average price] per day. */
export type HistoryTuple = [string, string, number, [number, number, number][]];

/** Everything the browser needs to compute routes, frozen at one moment. */
export interface Snapshot {
  version: 1;
  server: string;
  /** Moment the prices were fetched, epoch milliseconds. */
  generatedAt: number;
  /** Oldest price kept, in hours. */
  maxAgeHours: number;
  /** Items in scope, each with only the recipes in scope. */
  items: CraftItem[];
  bonuses: CityBonuses;
  /** Display names of the ingredients in scope. */
  names: Record<string, string>;
  prices: PriceTuple[];
  history: HistoryTuple[];
}

export function encodePrices(rows: readonly PriceRow[]): PriceTuple[] {
  return rows
    .filter((r) => (r.sellMin > 0 && r.sellMinDate !== null) || (r.buyMax > 0 && r.buyMaxDate !== null))
    .map((r) => [r.itemId, r.city, r.quality, r.sellMin, r.sellMinDate ?? 0, r.buyMax, r.buyMaxDate ?? 0]);
}

export function decodePrices(tuples: readonly PriceTuple[]): PriceRow[] {
  return tuples.map(([itemId, city, quality, sellMin, sellMinDate, buyMax, buyMaxDate]) => ({
    itemId,
    city,
    quality,
    sellMin,
    sellMinDate: sellMinDate || null,
    sellMax: 0,
    sellMaxDate: null,
    buyMin: 0,
    buyMinDate: null,
    buyMax,
    buyMaxDate: buyMaxDate || null,
  }));
}

export function encodeHistory(series: readonly HistorySeries[]): HistoryTuple[] {
  return series
    .filter((s) => s.data.length > 0)
    .map((s) => [s.itemId, s.location, s.quality, s.data.map((p) => [p.timestamp, p.itemCount, p.avgPrice])]);
}

export function decodeHistory(tuples: readonly HistoryTuple[]): HistorySeries[] {
  return tuples.map(([itemId, location, quality, data]) => ({
    itemId,
    location,
    quality,
    data: data.map(([timestamp, itemCount, avgPrice]) => ({ timestamp, itemCount, avgPrice })),
  }));
}
