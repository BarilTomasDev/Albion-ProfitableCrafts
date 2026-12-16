import type { CityBonuses } from "../recipes/bonuses.ts";
import { isReturnable, isTradableRecipe } from "../recipes/helpers.ts";
import type { CraftItem, Recipe } from "../recipes/types.ts";
import { SETUP_FEE, ingredientCost, netInstantSale, netSellOrder, productionBonus, returnRate, salesTax, stationFee } from "./formulas.ts";
import type { HistoryBook } from "./liquidity.ts";
import type { PriceBook, SellQuote } from "./price-book.ts";
import { BLACK_MARKET } from "./routes.ts";

/** "instant" sells into a buy order; "order" lists a sell order. */
export type SaleMode = "instant" | "order";

export interface BlackMarketParams {
  craftCity: string;
  premium: boolean;
  saleMode: SaleMode;
  /** Quality every craft is assumed to reach. */
  quality: number;
  focus: boolean;
  /** Production bonus added by Focus, as a fraction. */
  focusBonus: number;
  stationFeePer100Nutrition: number;
  stationFeePerCraft: number;
  /** Chance of losing the cargo on the way to Caerleon, between 0 and 1. */
  lossRate: number;
  /** Prices older than this are kept but marked as stale. */
  maxAgeHours: number;
}

export interface CraftInput {
  id: string;
  count: number;
  returnable: boolean;
  /** Lowest sell order in the crafting city, null when nothing is listed. */
  unitPrice: number | null;
  ageHours: number | null;
}

export interface CraftCost {
  inputs: CraftInput[];
  returnRate: number;
  /** Silver the following amounts add up to; null when an ingredient has no price. */
  total: number | null;
  /** Returnable ingredients at full price. */
  resources: number;
  /** Expected value of the ingredients given back. */
  returned: number;
  /** Artefacts and other ingredients the game never returns. */
  fixed: number;
  stationFee: number;
  /** False when the recipe has no item value, so only the flat fee is counted. */
  feeKnown: boolean;
  /** Silver the recipe itself charges. */
  silver: number;
}

export interface Sale {
  /** Gross price per item on the Black Market, null when there is none. */
  price: number | null;
  ageHours: number | null;
  tax: number;
  setupFee: number;
  /** Silver received per craft. */
  net: number | null;
}

export interface BlackMarketRow {
  itemId: string;
  base: string;
  name: string | null;
  tier: number;
  enchant: number;
  quality: number;
  cost: CraftCost;
  sale: Sale;
  profit: number | null;
  /** Profit divided by the craft cost. */
  margin: number | null;
  /** Profit once the transport risk is taken into account. */
  expectedProfit: number | null;
  /** Items of this quality traded per day on the Black Market, null without history. */
  volumePerDay: number | null;
  /** The same over every quality, null without any recorded sale. */
  totalVolumePerDay: number | null;
  /** Age of the oldest price used, in hours. */
  worstAgeHours: number | null;
  stale: boolean;
}

/** Expected profit when the whole cargo is lost with probability `lossRate`. */
export const expectedProfit = (profit: number, cost: number, lossRate: number): number => profit * (1 - lossRate) - cost * lossRate;

/** Ids of the crafted items, and of everything their recipes consume. */
export function familyIds(items: readonly CraftItem[]): { products: string[]; ingredients: string[] } {
  const products = new Set<string>();
  const ingredients = new Set<string>();
  for (const item of items) {
    products.add(item.id);
    for (const recipe of item.recipes) for (const input of recipe.inputs) ingredients.add(input.id);
  }
  return { products: [...products].sort(), ingredients: [...ingredients].sort() };
}

function craftCost(recipe: Recipe, book: PriceBook, rate: number, params: BlackMarketParams): CraftCost {
  const inputs: CraftInput[] = recipe.inputs.map((input) => {
    const quote = book.sell(input.id, params.craftCity, 1);
    return {
      id: input.id,
      count: input.count,
      returnable: isReturnable(input),
      unitPrice: quote?.price ?? null,
      ageHours: quote?.ageHours ?? null,
    };
  });
  const priced = inputs.map((i) => ({ count: i.count, returnable: i.returnable, unitPrice: i.unitPrice ?? 0 }));
  const resources = ingredientCost(priced.filter((i) => i.returnable), 0);
  const fixed = ingredientCost(priced.filter((i) => !i.returnable), 0);
  const afterReturn = ingredientCost(priced, rate);
  const feeKnown = recipe.value !== undefined;
  const fee = params.stationFeePerCraft + (feeKnown ? stationFee(recipe.value as number, params.stationFeePer100Nutrition) : 0);
  const complete = inputs.every((i) => i.unitPrice !== null);
  return {
    inputs,
    returnRate: rate,
    total: complete ? afterReturn + fee + recipe.silver : null,
    resources,
    returned: resources + fixed - afterReturn,
    fixed,
    stationFee: fee,
    feeKnown,
    silver: recipe.silver,
  };
}

const missingCount = (cost: CraftCost): number => cost.inputs.filter((i) => i.unitPrice === null).length;
const isFresh = (cost: CraftCost, maxAgeHours: number): boolean => cost.inputs.every((i) => (i.ageHours ?? 0) <= maxAgeHours);

/** Fully priced first, then fresh prices, then the cheapest. */
function betterCost(a: CraftCost, b: CraftCost, maxAgeHours: number): boolean {
  if (missingCount(a) !== missingCount(b)) return missingCount(a) < missingCount(b);
  if (isFresh(a, maxAgeHours) !== isFresh(b, maxAgeHours)) return isFresh(a, maxAgeHours);
  return a.total !== null && b.total !== null && a.total < b.total;
}

function saleOf(quote: SellQuote | null, amount: number, params: BlackMarketParams): Sale {
  if (!quote) return { price: null, ageHours: null, tax: 0, setupFee: 0, net: null };
  const instant = params.saleMode === "instant";
  return {
    price: quote.price,
    ageHours: quote.ageHours,
    tax: quote.price * salesTax(params.premium) * amount,
    setupFee: instant ? 0 : quote.price * SETUP_FEE * amount,
    net: (instant ? netInstantSale : netSellOrder)(quote.price, params.premium) * amount,
  };
}

/**
 * One row per item, whatever data is missing: a row without a price keeps null figures
 * instead of being dropped. Materials are bought in the crafting city and the product is
 * sold on the Black Market. The price book must not filter on age, stale prices are only marked.
 */
export function blackMarketRows(
  items: readonly CraftItem[],
  book: PriceBook,
  history: HistoryBook | null,
  bonuses: CityBonuses,
  params: BlackMarketParams,
): BlackMarketRow[] {
  const bonus = bonuses[params.craftCity];
  if (!bonus) return [];
  const rows: BlackMarketRow[] = [];
  for (const item of items) {
    const rate = returnRate(productionBonus(bonus, item.craftingCategory, params.focus ? params.focusBonus : 0));
    let chosen: { recipe: Recipe; cost: CraftCost } | null = null;
    for (const recipe of item.recipes) {
      if (!isTradableRecipe(recipe)) continue;
      const cost = craftCost(recipe, book, rate, params);
      if (!chosen || betterCost(cost, chosen.cost, params.maxAgeHours)) chosen = { recipe, cost };
    }
    if (!chosen) continue;
    const { recipe, cost } = chosen;

    const quality = Math.min(params.quality, Math.max(1, item.maxQuality));
    const quote = params.saleMode === "instant" ? book.bid(item.id, BLACK_MARKET, quality) : book.sell(item.id, BLACK_MARKET, quality);
    const sale = saleOf(quote, recipe.amount, params);

    const profit = sale.net !== null && cost.total !== null ? sale.net - cost.total : null;
    const ages = [sale.ageHours, ...cost.inputs.map((i) => i.ageHours)].filter((a): a is number => a !== null);
    const worstAgeHours = ages.length > 0 ? Math.max(...ages) : null;

    rows.push({
      itemId: item.id,
      base: item.base,
      name: item.name,
      tier: item.tier,
      enchant: item.enchant,
      quality,
      cost,
      sale,
      profit,
      margin: profit !== null && cost.total !== null && cost.total > 0 ? profit / cost.total : null,
      expectedProfit: profit !== null && cost.total !== null ? expectedProfit(profit, cost.total, params.lossRate) : null,
      volumePerDay: history?.get(item.id, BLACK_MARKET, quality)?.volumePerDay ?? null,
      totalVolumePerDay: history?.totalVolume(item.id, BLACK_MARKET) || null,
      worstAgeHours,
      stale: worstAgeHours !== null && worstAgeHours > params.maxAgeHours,
    });
  }
  return rows;
}

export type SortKey = "name" | "tier" | "price" | "cost" | "profit" | "margin" | "expectedProfit" | "volume" | "age";

const SORT_VALUE: Record<Exclude<SortKey, "name">, (r: BlackMarketRow) => number | null> = {
  tier: (r) => r.tier * 10 + r.enchant,
  price: (r) => r.sale.price,
  cost: (r) => r.cost.total,
  profit: (r) => r.profit,
  margin: (r) => r.margin,
  expectedProfit: (r) => r.expectedProfit,
  volume: (r) => r.volumePerDay,
  age: (r) => r.worstAgeHours,
};

/** Sorted copy. Rows without the sorted figure go last, and stale rows after fresh ones. */
export function sortRows(rows: readonly BlackMarketRow[], key: SortKey, dir: 1 | -1): BlackMarketRow[] {
  return [...rows].sort((a, b) => {
    if (key === "name") return dir * (a.name ?? a.itemId).localeCompare(b.name ?? b.itemId, "fr") || a.tier - b.tier || a.enchant - b.enchant;
    const x = SORT_VALUE[key](a);
    const y = SORT_VALUE[key](b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    if (key !== "age" && a.stale !== b.stale) return Number(a.stale) - Number(b.stale);
    return dir * (x - y);
  });
}

export type MarginLevel = "negative" | "low" | "good";

export const marginLevel = (margin: number, lowBelow: number): MarginLevel => (margin < 0 ? "negative" : margin < lowBelow ? "low" : "good");

export interface BudgetLine {
  itemId: string;
  quantity: number;
  cost: number;
  profit: number;
  expectedProfit: number;
}

export interface BudgetPlan {
  lines: BudgetLine[];
  cost: number;
  profit: number;
  expectedProfit: number;
}

/**
 * Splits a budget in equal shares between the rows that can be priced, and counts the whole
 * crafts each share pays for. The cost of a craft is net of returned resources.
 */
export function budgetPlan(rows: readonly BlackMarketRow[], budget: number): BudgetPlan {
  const usable = rows.filter((r) => r.cost.total !== null && r.cost.total > 0 && r.profit !== null);
  const share = usable.length > 0 ? Math.max(0, budget) / usable.length : 0;
  const lines = usable.map((r) => {
    const unit = r.cost.total as number;
    const quantity = Math.floor(share / unit);
    return {
      itemId: r.itemId,
      quantity,
      cost: quantity * unit,
      profit: quantity * (r.profit as number),
      expectedProfit: quantity * (r.expectedProfit as number),
    };
  });
  const sum = (pick: (l: BudgetLine) => number): number => lines.reduce((total, line) => total + pick(line), 0);
  return { lines, cost: sum((l) => l.cost), profit: sum((l) => l.profit), expectedProfit: sum((l) => l.expectedProfit) };
}
