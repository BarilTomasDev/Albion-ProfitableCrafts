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
  /**
   * How many levels of intermediate resources may be crafted instead of bought (a plank made from
   * wood and the plank below, itself made from wood and the plank below, ...). 0 buys every ingredient.
   */
  maxDepth: number;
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
  maxDepth: 0,
};

/** Share of the output that must have a usable price for a route to exist. */
const MIN_PRICED_SHARE = 0.5;
/** Qualities below this share do not drive the age of a route. */
const AGE_SHARE = 0.05;

export type Confidence = "A" | "B" | "C";

/** How an ingredient is crafted rather than bought: where, with which return, and from what. */
export interface MadeInput {
  craftCity: string;
  returnRate: number;
  /** Station cost of one craft of the ingredient. */
  stationFee: number;
  /** False when the ingredient has no item value, so its station fee is not counted. */
  feeKnown: boolean;
  /** Inputs of one craft, each bought or made in turn. */
  steps: MaterialLine[];
}

export interface MaterialLine {
  id: string;
  count: number;
  /** City where it is bought, or where it is crafted when `via` is set. */
  city: string;
  /** Silver per unit: the market price, or what one unit costs to craft. */
  unitPrice: number;
  returnable: boolean;
  ageHours: number;
  via?: MadeInput;
}

const leafCities = (line: MaterialLine): string[] => (line.via ? line.via.steps.flatMap(leafCities) : [line.city]);
const madeCities = (line: MaterialLine): string[] => (line.via ? [line.via.craftCity, ...line.via.steps.flatMap(madeCities)] : []);
const hasUnknownFee = (line: MaterialLine): boolean => (line.via ? !line.via.feeKnown || line.via.steps.some(hasUnknownFee) : false);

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
  /** Cities where an ingredient is crafted before the final craft, apart from the crafting city itself. */
  madeCities: string[];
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

/** Refined resources by id, with every recipe that can be priced, whatever their tier. */
export function refiningTable(items: Iterable<CraftItem>): Map<string, CraftItem> {
  const table = new Map<string, CraftItem>();
  for (const item of items) {
    if (!isRefining(item) || item.enchant !== 0) continue;
    const recipes = item.recipes.filter((r) => !hasArtefact(r) && isTradableRecipe(r));
    if (recipes.length === 0) continue;
    const known = table.get(item.id);
    if (!known) {
      table.set(item.id, { ...item, recipes: [...recipes] });
      continue;
    }
    for (const recipe of recipes) if (!known.recipes.includes(recipe)) known.recipes.push(recipe);
  }
  return table;
}

/** Cheapest way to get one unit of a resource: bought where it is cheapest, or crafted when that costs less. */
type UnitResolver = (id: string, depth: number) => MaterialLine | null;

function unitResolver(refining: ReadonlyMap<string, CraftItem>, book: PriceBook, bonuses: CityBonuses, params: Params): UnitResolver {
  const memo = new Map<string, MaterialLine | null>();

  /** Cheapest craft of one resource, its inputs resolved with `depth` levels left. */
  const cheapestCraft = (item: CraftItem, depth: number): MaterialLine | null => {
    let best: MaterialLine | null = null;
    for (const recipe of item.recipes) {
      for (const craftCity of params.craftCities) {
        const bonus = bonuses[craftCity];
        if (!bonus) continue;
        const rate = returnRate(productionBonus(bonus, item.craftingCategory, params.dailyBonus, true));
        const steps: MaterialLine[] = [];
        for (const input of recipe.inputs) {
          const unit = resolve(input.id, depth);
          if (!unit) break;
          steps.push({ ...unit, count: input.count, returnable: isReturnable(input) });
        }
        if (steps.length !== recipe.inputs.length) continue;
        const feeRate = params.stationFeeByCity[craftCity] ?? params.stationFeePer100Nutrition;
        const feeKnown = recipe.value !== undefined;
        const stationCost = params.stationFeePerCraft + (feeKnown ? stationFee(recipe.value as number, feeRate) : 0);
        const inputs = steps.reduce((sum, m) => sum + m.count * m.unitPrice * (m.returnable ? 1 - rate : 1), 0);
        const unitPrice = (inputs + stationCost + recipe.silver) / recipe.amount;
        if (best && unitPrice >= best.unitPrice) continue;
        best = {
          id: item.id,
          count: 1,
          city: craftCity,
          unitPrice,
          returnable: true,
          ageHours: Math.max(0, ...steps.map((m) => m.ageHours)),
          via: { craftCity, returnRate: rate, stationFee: stationCost, feeKnown, steps },
        };
      }
    }
    return best;
  };

  const resolve: UnitResolver = (id, depth) => {
    const key = `${id}|${depth}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let best: MaterialLine | null = null;
    const quotes = book.sellsFor(id, params.buyCities);
    if (quotes.length > 0) {
      const cheapest = quotes.reduce((a, b) => (b.quote.price < a.quote.price ? b : a));
      best = { id, count: 1, city: cheapest.city, unitPrice: cheapest.quote.price, returnable: true, ageHours: cheapest.quote.ageHours };
    }
    const item = depth > 0 ? refining.get(id) : undefined;
    if (item) {
      const made = cheapestCraft(item, depth - 1);
      if (made && (!best || made.unitPrice < best.unitPrice)) best = made;
    }
    memo.set(key, best);
    return best;
  };
  return resolve;
}

interface BuyPlan {
  mode: "cheapest" | "single";
  lines: MaterialLine[];
}

/** Purchase plans for one recipe; none when an ingredient has no usable price. */
function buyPlans(recipe: Recipe, params: Params, resolve: UnitResolver, resolveIn: (city: string) => UnitResolver): BuyPlan[] {
  const plans: BuyPlan[] = [];
  let cheapestCity: string | null = null;

  if (params.sourcing !== "single") {
    const lines: MaterialLine[] = [];
    for (const input of recipe.inputs) {
      const unit = resolve(input.id, params.maxDepth);
      if (!unit) break;
      lines.push({ ...unit, count: input.count, returnable: isReturnable(input) });
    }
    if (lines.length === recipe.inputs.length) {
      plans.push({ mode: "cheapest", lines });
      const cities = new Set(lines.flatMap(leafCities));
      if (cities.size === 1) cheapestCity = [...cities][0] as string;
    }
  }

  if (params.sourcing !== "cheapest") {
    for (const city of params.buyCities) {
      // A plan that buys everything in the cheapest city is already covered.
      if (cheapestCity === city && params.sourcing === "both") continue;
      // Every purchase, those that feed a crafted ingredient included, happens in this one city.
      const here = resolveIn(city);
      const lines: MaterialLine[] = [];
      for (const input of recipe.inputs) {
        const unit = here(input.id, params.maxDepth);
        if (!unit) break;
        lines.push({ ...unit, count: input.count, returnable: isReturnable(input) });
      }
      if (lines.length === recipe.inputs.length) plans.push({ mode: "single", lines });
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
export function computeRoutes(
  scope: readonly ScopedRecipe[],
  book: PriceBook,
  bonuses: CityBonuses,
  params: Params,
  /** Refined resources that may be crafted instead of bought; defaults to the ones found in the scope. */
  refining: ReadonlyMap<string, CraftItem> = refiningTable(scope.map((s) => s.item)),
): Route[] {
  const resolve = unitResolver(refining, book, bonuses, params);
  const perCity = new Map<string, UnitResolver>();
  const resolveIn = (city: string): UnitResolver => {
    let known = perCity.get(city);
    if (!known) {
      known = unitResolver(refining, book, bonuses, { ...params, buyCities: params.buyCities.includes(city) ? [city] : [] });
      perCity.set(city, known);
    }
    return known;
  };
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

    const plans = buyPlans(recipe, params, resolve, resolveIn);
    if (plans.length === 0) continue;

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
      const materials = plan.lines;
      const materialsAge = Math.max(0, ...materials.map((m) => m.ageHours));
      const buyCities = [...new Set(materials.flatMap(leafCities))].sort();
      const madeAt = materials.flatMap(madeCities);
      const unknownInnerFee = materials.some(hasUnknownFee);

      for (const [craftCity, rate] of rates) {
        const materialsCost = materials.reduce((sum, m) => sum + m.count * m.unitPrice * (m.returnable ? 1 - rate : 1), 0);
        const feeRate = params.stationFeeByCity[craftCity] ?? params.stationFeePer100Nutrition;
        const feeKnown = recipe.value !== undefined;
        const stationCost = params.stationFeePerCraft + (feeKnown ? stationFee(recipe.value as number, feeRate) : 0);

        for (const quote of quotes) {
          const stops = [...new Set([...buyCities, ...madeAt, craftCity, physicalCity(quote.city)])];
          const legs = stops.length - 1;
          const transportCost = (legs * params.transportCostPerLeg) / Math.max(1, params.craftsPerTrip);
          const spent = materialsCost + stationCost + recipe.silver + transportCost;
          const profit = quote.expectedNet - spent;
          const worstAgeHours = Math.max(materialsAge, quote.ageHours);

          const flags: string[] = [];
          if (medianPrice !== null && (quote.expectedGross > medianPrice * 3 || quote.expectedGross < medianPrice / 3)) flags.push("price-outlier");
          if (quote.pricedShare < 0.999) flags.push("partly-unpriced");
          if (feeRate > 0 && (!feeKnown || unknownInnerFee)) flags.push("station-fee-unknown");

          routes.push({
            id: `${item.id}|${recipeIndex}|${plan.mode}:${buyCities.join("+")}|${craftCity}|${quote.city}`,
            itemId: item.id,
            name: item.name,
            tier: item.tier,
            category: item.craftingCategory,
            buyMode: plan.mode,
            buyCities,
            madeCities: [...new Set(madeAt)].filter((city) => city !== craftCity).sort(),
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
