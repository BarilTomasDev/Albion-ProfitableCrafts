import type { PriceRow } from "../api/types.ts";

export interface SellQuote {
  price: number;
  /** Age of the upload behind the price, in hours. */
  ageHours: number;
}

const HOUR_MS = 3_600_000;

/** Lowest sell-order price per item, city and quality, with a freshness limit. */
export class PriceBook {
  private readonly sells = new Map<string, SellQuote>();
  private readonly bids = new Map<string, SellQuote>();

  constructor(rows: readonly PriceRow[], now: number, maxAgeHours: number) {
    for (const r of rows) {
      const key = `${r.itemId}|${r.city}|${r.quality}`;
      if (r.sellMin > 0 && r.sellMinDate !== null) {
        const ageHours = (now - r.sellMinDate) / HOUR_MS;
        const existing = this.sells.get(key);
        if (ageHours <= maxAgeHours && (!existing || r.sellMin < existing.price)) {
          this.sells.set(key, { price: r.sellMin, ageHours: Math.max(0, ageHours) });
        }
      }
      if (r.buyMax > 0 && r.buyMaxDate !== null) {
        const ageHours = (now - r.buyMaxDate) / HOUR_MS;
        const existing = this.bids.get(key);
        if (ageHours <= maxAgeHours && (!existing || r.buyMax > existing.price)) {
          this.bids.set(key, { price: r.buyMax, ageHours: Math.max(0, ageHours) });
        }
      }
    }
  }

  sell(itemId: string, city: string, quality = 1): SellQuote | null {
    return this.sells.get(`${itemId}|${city}|${quality}`) ?? null;
  }

  /** Highest buy-order price per item, city and quality: what an instant sale receives. */
  bid(itemId: string, city: string, quality = 1): SellQuote | null {
    return this.bids.get(`${itemId}|${city}|${quality}`) ?? null;
  }

  /** Every fresh sell price of an item for one quality, by city. */
  sellsFor(itemId: string, cities: readonly string[], quality = 1): { city: string; quote: SellQuote }[] {
    const out: { city: string; quote: SellQuote }[] = [];
    for (const city of cities) {
      const quote = this.sell(itemId, city, quality);
      if (quote) out.push({ city, quote });
    }
    return out;
  }

  get size(): number {
    return this.sells.size;
  }
}
