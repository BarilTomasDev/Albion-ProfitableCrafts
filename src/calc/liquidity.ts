import type { HistorySeries } from "../api/types.ts";
import type { Confidence, Route } from "./routes.ts";

const DAY_MS = 86_400_000;
const QUALITIES = [1, 2, 3, 4, 5] as const;

export interface Liquidity {
  /** Items sold per day over the window, empty days counted as zero. */
  volumePerDay: number;
  /** Volume-weighted average price over the window, null without sales. */
  avgPrice: number | null;
  /** Days of the window with at least one sale. */
  activeDays: number;
}

/** Daily history reduced to a few figures per item, city and quality. */
export class HistoryBook {
  private readonly stats = new Map<string, Liquidity>();

  constructor(series: readonly HistorySeries[], now: number, windowDays = 7) {
    const todayStart = Math.floor(now / DAY_MS) * DAY_MS;
    const from = todayStart - (windowDays - 1) * DAY_MS;
    for (const s of series) {
      let items = 0;
      let value = 0;
      let active = 0;
      for (const p of s.data) {
        if (p.timestamp < from || p.itemCount <= 0) continue;
        items += p.itemCount;
        value += p.itemCount * p.avgPrice;
        active += 1;
      }
      this.stats.set(`${s.itemId}|${s.location}|${s.quality}`, {
        volumePerDay: items / windowDays,
        avgPrice: items > 0 ? value / items : null,
        activeDays: active,
      });
    }
  }

  get(itemId: string, city: string, quality = 1): Liquidity | null {
    return this.stats.get(`${itemId}|${city}|${quality}`) ?? null;
  }

  /** Daily volume summed over every quality. */
  totalVolume(itemId: string, city: string): number {
    return QUALITIES.reduce((sum, q) => sum + (this.get(itemId, city, q)?.volumePerDay ?? 0), 0);
  }
}

export interface LiquidityParams {
  /** Below this average daily volume the route is considered illiquid. */
  minDailyVolume: number;
  /** Fewer active days than this in the window means too little evidence. */
  minActiveDays: number;
  /** Share of the daily volume one crafter is assumed able to sell. */
  shareOfVolume: number;
  /** A current price above the weekly average by more than this is treated as a spike. */
  maxUpwardDeviation: number;
  /** Above this deviation the route is flagged but kept. */
  warnDeviation: number;
  /** Qualities below this share of the output do not constrain the sellable quantity. */
  minQualityShare: number;
}

/** Starting values, to be calibrated against real data. */
export const defaultLiquidityParams: LiquidityParams = {
  minDailyVolume: 5,
  minActiveDays: 3,
  shareOfVolume: 0.2,
  maxUpwardDeviation: 0.6,
  warnDeviation: 0.25,
  minQualityShare: 0.05,
};

export type LiquidityStatus = "ok" | "no-history" | "other-qualities-only" | "thin-history" | "illiquid" | "price-spike";

export interface Verification {
  status: LiquidityStatus;
  /** Quality that most crafts end in. */
  dominantQuality: number;
  /** Daily volume and active days of that quality. */
  volumePerDay: number;
  activeDays: number;
  /** Daily volume of all qualities together. */
  totalVolumePerDay: number;
  /** Highest gap between a quality price and its weekly average (0.2 means 20 % above). */
  deviation: number | null;
  /** Crafts per day whose output the market can absorb, quality by quality. */
  realisticQty: number;
  /** Expected gross price when each quality is capped at its weekly average. */
  anchoredPrice: number;
  anchoredProfit: number;
  /** Anchored profit per craft times the realistic quantity. */
  realisticProfit: number;
  confidence: Confidence;
}

export interface VerifiedRoute extends Route {
  check: Verification;
}

const RANK: Record<Confidence, number> = { A: 0, B: 1, C: 2 };
const worse = (a: Confidence, b: Confidence): Confidence => (RANK[a] >= RANK[b] ? a : b);

export function volumeGrade(volumePerDay: number): Confidence {
  if (volumePerDay >= 30) return "A";
  if (volumePerDay >= 10) return "B";
  return "C";
}

export function verifyRoutes(routes: readonly Route[], book: HistoryBook, params: LiquidityParams = defaultLiquidityParams): VerifiedRoute[] {
  return routes.map((route) => {
    const spent = route.netRevenue - route.profit;
    const lines = route.qualityMix;
    const dominant = lines.reduce((a, b) => (b.share > a.share ? b : a));
    const statsOf = (q: number) => book.get(route.itemId, route.sellCity, q);

    let anchoredNet = 0;
    let anchoredGross = 0;
    let deviation: number | null = null;
    let crafts = Number.POSITIVE_INFINITY;
    for (const line of lines) {
      const stats = statsOf(line.quality);
      const avg = stats?.avgPrice ?? null;
      const anchored = avg ? Math.min(line.price, avg) : line.price;
      anchoredNet += line.share * line.net * (anchored / line.price);
      anchoredGross += line.share * anchored;
      if (line.share >= params.minQualityShare) {
        if (avg) deviation = Math.max(deviation ?? Number.NEGATIVE_INFINITY, line.price / avg - 1);
        crafts = Math.min(crafts, (params.shareOfVolume * (stats?.volumePerDay ?? 0)) / line.share);
      }
    }
    const anchoredProfit = anchoredNet - spent;
    const realisticQty = Number.isFinite(crafts) ? Math.floor(crafts) : 0;

    const domStats = statsOf(dominant.quality);
    const volumePerDay = domStats?.volumePerDay ?? 0;
    const activeDays = domStats?.activeDays ?? 0;
    const totalVolumePerDay = book.totalVolume(route.itemId, route.sellCity);

    let status: LiquidityStatus = "ok";
    if (totalVolumePerDay === 0) status = "no-history";
    else if (activeDays === 0) status = totalVolumePerDay >= params.minDailyVolume ? "other-qualities-only" : "illiquid";
    else if (activeDays < params.minActiveDays) status = "thin-history";
    else if (volumePerDay < params.minDailyVolume || realisticQty < 1) status = "illiquid";
    else if (deviation !== null && deviation > params.maxUpwardDeviation) status = "price-spike";

    const flags = [...route.flags];
    if (status === "ok" && deviation !== null && deviation > params.warnDeviation) flags.push("above-weekly-average");

    return {
      ...route,
      flags,
      check: {
        status,
        dominantQuality: dominant.quality,
        volumePerDay,
        activeDays,
        totalVolumePerDay,
        deviation,
        realisticQty,
        anchoredPrice: anchoredGross,
        anchoredProfit,
        realisticProfit: anchoredProfit * realisticQty,
        confidence: worse(route.confidence, volumeGrade(volumePerDay)),
      },
    };
  });
}

/** Routes that survive every check and stay profitable on the conservative price. */
export const isReliable = (r: VerifiedRoute): boolean => r.check.status === "ok" && r.check.anchoredProfit > 0;
