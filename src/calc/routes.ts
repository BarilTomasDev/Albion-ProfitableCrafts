import { hasArtefact, isRefining, isReturnable, isTradableRecipe } from "../recipes/helpers.ts";
import type { CityBonuses } from "../recipes/bonuses.ts";
import type { CraftItem, Recipe } from "../recipes/types.ts";
import { netInstantSale, netSellOrder, productionBonus, returnRate, stationFee } from "./formulas.ts";
import type { PriceBook } from "./price-book.ts";
import { qualityDistribution } from "./quality.ts";

export interface Params {
  premium: boolean;
  /** Daily production bonus event, as a fraction (0.1 = +10 points). Not available in public data. */
  dailyBonus: number;
  /** Flat station cost added to every craft, in silver. */
  stationFeePerCraft: number;
  /** Station fee in silver per 100 nutrition, as shown at the station. Owners set it, so it is not in public data. */
  stationFeePer100Nutrition: number;
  /** Fee per 100 nutrition for a given crafting city, overriding the general one. */
  stationFeeByCity: Readonly<Record<string, number>>;
  /** Crafting quality bonus in points (100 points = one extra quality roll). */
  qualityBonus: number;
  /**
   * How materials are bought: "cheapest" takes each ingredient where it costs least,
   * "single" buys everything in one city, "both" explores the two.
   */
  sourcing: Sourcing;
  /** Silver cost of one leg of the trip (a move between two cities), shared by the crafts of a trip. */
  transportCostPerLeg: number;
  /** Crafts carried by one trip, used to share the transport cost. */
  craftsPerTrip: number;
  /** Cities where materials can be bought. */
  buyCities: readonly string[];
  /** Cities where crafting is considered. */
  craftCities: readonly string[];
  /** Cities where the product can be sold. */
  sellCities: readonly string[];
}

export type Sourcing = "cheapest" | "single" | "both";

export const MARKET_CITIES = [
  "Bridgewatch",
  "Brecilien",
  "Caerleon",
  "Fort Sterling",
  "Lymhurst",
  "Martlock",
  "Thetford",
] as const;

/** Market that buys straight into buy orders, located in Caerleon. */
export const BLACK_MARKET = "Black Market";

export const SELL_CITIES = [...MARKET_CITIES, BLACK_MARKET] as const;

/** City a player has to be in to use a market. */
export const physicalCity = (market: string): string => (market === BLACK_MARKET ? "Caerleon" : market);

export const defaultParams: Params = {
  premium: true,
  dailyBonus: 0,
  stationFeePerCraft: 0,
  stationFeePer100Nutrition: 0,
  stationFeeByCity: {},
  qualityBonus: 0,
  sourcing: "cheapest",
  transportCostPerLeg: 0,
  craftsPerTrip: 50,
  buyCities: MARKET_CITIES,
  craftCities: MARKET_CITIES,
  sellCities: SELL_CITIES,
};

/** Share of the output that must have a usable price for a route to exist. */
const MIN_PRICED_SHARE = 0.5;
/** Qualities below this share do not drive the age of a route. */
const AGE_SHARE = 0.05;

export type Confidence = "A" | "B" | "C";

export interface MaterialLine {
  id: string;
  count: number;
  city: string;
  unitPrice: number;
  returnable: boolean;
  ageHours: number;
}

/** One quality of the crafted item and the price used for it. */
export interface QualityLine {
  quality: number;
  /** Probability that a craft ends in this quality. */
  share: number;
  /** Gross price per item. */
  price: number;
  /** Silver received per craft after tax and fees. */
  net: number;
  /** "lower" means no listing exists for this quality, so the next lower quality price is used. */
  source: "own" | "lower";
  ageHours: number;
}

export interface Route {
  /** Unique key: item, recipe, purchase plan, crafting city and selling city. */
  id: string;
  itemId: string;
  name: string | null;
  tier: number;
  category: string | null;
  /** "single" when every material comes from one city, otherwise each from its cheapest city. */
  buyMode: "cheapest" | "single";
  /** Cities where materials are bought. */
  buyCities: string[];
  craftCity: string;
  /** Market where the product ends up; "Black Market" is an instant sale. */
  sellCity: string;
  /** "order" lists a sell order (fees and wait); "instant" fills an existing buy order. */
  sellMode: "order" | "instant";
  /** Distinct cities to visit, and the number of moves between them. */
  stops: string[];
  legs: number;
  returnRate: number;
  qualityBonus: number;
  /** Expected gross price per item, over the quality distribution. */
  sellPrice: number;
  /** Expected silver received per craft after tax and fees. */
  netRevenue: number;
  materialsCost: number;
  stationFee: number;
  /** Share of the transport cost carried by one craft. */
  transportCost: number;
  profit: number;
  /** Profit divided by the money spent on materials and fees. */
  margin: number;
  materials: MaterialLine[];
  qualityMix: QualityLine[];
  /** Share of the quality distribution that has a price. */
  pricedShare: number;
  /** Age of the oldest price used, in hours. */
  worstAgeHours: number;
  confidence: Confidence;
  flags: string[];
}

/** Item and recipe pairs the first version can price: no artefact, every input sold on the market. */
export interface ScopedRecipe {
  item: CraftItem;
  recipe: Recipe;
}

export function selectScope(items: readonly CraftItem[], minTier = 4, maxTier = 8): ScopedRecipe[] {
  const out: ScopedRecipe[] = [];
  for (const item of items) {
    if (item.enchant !== 0 || item.tier < minTier || item.tier > maxTier) continue;
    for (const recipe of item.recipes) {
      if (hasArtefact(recipe) || !isTradableRecipe(recipe)) continue;
      out.push({ item, recipe });
    }
  }
  return out;
}

/** Every item and ingredient id that must be priced for a scope. */
export function scopeIds(scope: readonly ScopedRecipe[]): string[] {
  const ids = new Set<string>();
  for (const { item, recipe } of scope) {
    ids.add(item.id);
    for (const input of recipe.inputs) ids.add(input.id);
  }
  return [...ids].sort();
}

export function confidenceFor(worstAgeHours: number): Confidence {
  if (worstAgeHours <= 2) return "A";
  if (worstAgeHours <= 6) return "B";
  return "C";
}

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
};

interface CityQuote {
  city: string;
  instant: boolean;
  lines: QualityLine[];
  pricedShare: number;
  expectedGross: number;
  expectedNet: number;
  ageHours: number;
}

/**
 * Prices a crafted item in one city over the quality distribution.
 * A quality without listing is valued at the next lower quality price; when no lower
 * quality is listed either, its share counts for nothing.
 */
function quoteCity(book: PriceBook, itemId: string, city: string, distribution: readonly number[], params: Params, amount: number): CityQuote | null {
  const lines: QualityLine[] = [];
  const instant = city === BLACK_MARKET;
  let pricedShare = 0;
  for (let q = 1; q <= distribution.length; q += 1) {
    const share = distribution[q - 1] as number;
    if (share < 1e-4) continue;
    const lookup = (quality: number) => (instant ? book.bid(itemId, city, quality) : book.sell(itemId, city, quality));
    let quote = lookup(q);
    let source: "own" | "lower" = "own";
    for (let lower = q - 1; !quote && lower >= 1; lower -= 1) {
      quote = lookup(lower);
      source = "lower";
    }
    if (!quote) continue;
    pricedShare += share;
    const net = (instant ? netInstantSale : netSellOrder)(quote.price, params.premium) * amount;
    lines.push({ quality: q, share, price: quote.price, net, source, ageHours: quote.ageHours });
  }
  if (pricedShare < MIN_PRICED_SHARE) return null;
  const expectedGross = lines.reduce((s, l) => s + l.share * l.price, 0);
  const expectedNet = lines.reduce((s, l) => s + l.share * l.net, 0);
  const ageHours = Math.max(0, ...lines.filter((l) => l.share >= AGE_SHARE).map((l) => l.ageHours));
  return { city, instant, lines, pricedShare, expectedGross, expectedNet, ageHours };
}

interface BuyPlan {
  mode: "cheapest" | "single";
  lines: { input: Recipe["inputs"][number]; city: string; price: number; ageHours: number }[];
}

/** Purchase plans for one recipe, or null when an ingredient has no usable price. */
function buyPlans(recipe: Recipe, book: PriceBook, params: Params): BuyPlan[] | null {
  const perInput = recipe.inputs.map((input) => ({ input, quotes: book.sellsFor(input.id, params.buyCities) }));
  if (perInput.some((p) => p.quotes.length === 0)) return null;

  const plans: BuyPlan[] = [];
  const cheapestCities = new Set<string>();
  if (params.sourcing !== "single") {
    const lines = perInput.map(({ input, quotes }) => {
      const best = quotes.reduce((a, b) => (b.quote.price < a.quote.price ? b : a));
      cheapestCities.add(best.city);
      return { input, city: best.city, price: best.quote.price, ageHours: best.quote.ageHours };
    });
    plans.push({ mode: "cheapest", lines });
  }
  if (params.sourcing !== "cheapest") {
    for (const city of params.buyCities) {
      // A plan that buys everything in the cheapest city is already covered.
      if (cheapestCities.size === 1 && cheapestCities.has(city) && params.sourcing === "both") continue;
      const lines: BuyPlan["lines"] = [];
      for (const { input, quotes } of perInput) {
        const q = quotes.find((x) => x.city === city);
        if (!q) break;
        lines.push({ input, city, price: q.quote.price, ageHours: q.quote.ageHours });
      }
      if (lines.length === perInput.length) plans.push({ mode: "single", lines });
    }
  }
  return plans;
}

/**
 * Every combination of purchase plan, crafting city and selling city for each recipe.
 * Restrict `buyCities`, `craftCities` or `sellCities` to one city to fix a leg of the trip.
 * Revenue is the expectation over the crafted quality. A route is skipped when any price
 * it needs is missing or too old.
 */
export function computeRoutes(scope: readonly ScopedRecipe[], book: PriceBook, bonuses: CityBonuses, params: Params): Route[] {
  const routes: Route[] = [];
  const bonusDistribution = qualityDistribution(params.qualityBonus);
  const normalOnly = bonusDistribution.map((_, i) => (i === 0 ? 1 : 0));

  for (const { item, recipe } of scope) {
    const distribution = item.maxQuality <= 1 ? normalOnly : bonusDistribution;

    const rates = new Map<string, number>();
    for (const city of params.craftCities) {
      const bonus = bonuses[city];
      if (bonus) rates.set(city, returnRate(productionBonus(bonus, item.craftingCategory, params.dailyBonus, isRefining(item))));
    }
    if (rates.size === 0) continue;

    const plans = buyPlans(recipe, book, params);
    if (!plans || plans.length === 0) continue;

    const quotes: CityQuote[] = [];
    for (const city of params.sellCities) {
      const quote = quoteCity(book, item.id, city, distribution, params, recipe.amount);
      if (quote) quotes.push(quote);
    }
    if (quotes.length === 0) continue;
    // Sell-order cities set the reference; buy-order prices sit lower by nature.
    const orderQuotes = quotes.filter((q) => !q.instant);
    const medianPrice = orderQuotes.length >= 3 ? median(orderQuotes.map((q) => q.expectedGross)) : null;
    const recipeIndex = item.recipes.indexOf(recipe);

    for (const plan of plans) {
      const materials: MaterialLine[] = plan.lines.map((l) => ({
        id: l.input.id,
        count: l.input.count,
        city: l.city,
        unitPrice: l.price,
        returnable: isReturnable(l.input),
        ageHours: l.ageHours,
      }));
      const materialsAge = Math.max(0, ...materials.map((m) => m.ageHours));
      const buyCities = [...new Set(materials.map((m) => m.city))].sort();

      for (const [craftCity, rate] of rates) {
        const materialsCost = materials.reduce((sum, m) => sum + m.count * m.unitPrice * (m.returnable ? 1 - rate : 1), 0);
        const feeRate = params.stationFeeByCity[craftCity] ?? params.stationFeePer100Nutrition;
        const feeKnown = recipe.value !== undefined;
        const stationCost = params.stationFeePerCraft + (feeKnown ? stationFee(recipe.value as number, feeRate) : 0);

        for (const quote of quotes) {
          const stops = [...new Set([...buyCities, craftCity, physicalCity(quote.city)])];
          const legs = stops.length - 1;
          const transportCost = (legs * params.transportCostPerLeg) / Math.max(1, params.craftsPerTrip);
          const spent = materialsCost + stationCost + recipe.silver + transportCost;
          const profit = quote.expectedNet - spent;
          const worstAgeHours = Math.max(materialsAge, quote.ageHours);

          const flags: string[] = [];
          if (medianPrice !== null && (quote.expectedGross > medianPrice * 3 || quote.expectedGross < medianPrice / 3)) flags.push("price-outlier");
          if (quote.pricedShare < 0.999) flags.push("partly-unpriced");
          if (feeRate > 0 && !feeKnown) flags.push("station-fee-unknown");

          routes.push({
            id: `${item.id}|${recipeIndex}|${plan.mode}:${buyCities.join("+")}|${craftCity}|${quote.city}`,
            itemId: item.id,
            name: item.name,
            tier: item.tier,
            category: item.craftingCategory,
            buyMode: plan.mode,
            buyCities,
            craftCity,
            sellCity: quote.city,
            sellMode: quote.instant ? "instant" : "order",
            stops,
            legs,
            returnRate: rate,
            qualityBonus: params.qualityBonus,
            sellPrice: quote.expectedGross,
            netRevenue: quote.expectedNet,
            materialsCost,
            stationFee: stationCost,
            transportCost,
            profit,
            margin: spent > 0 ? profit / spent : 0,
            materials,
            qualityMix: quote.lines,
            pricedShare: quote.pricedShare,
            worstAgeHours,
            confidence: confidenceFor(worstAgeHours),
            flags,
          });
        }
      }
    }
  }
  return routes;
}
