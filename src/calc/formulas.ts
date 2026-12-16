import type { CityBonus } from "../recipes/bonuses.ts";

/** Fee charged when a sell order is listed, same with or without Premium. */
export const SETUP_FEE = 0.025;

/** Transaction tax on the final sale price. */
export const SALES_TAX = { standard: 0.08, premium: 0.04 } as const;

export const salesTax = (premium: boolean): number => (premium ? SALES_TAX.premium : SALES_TAX.standard);

/** Silver received for one item sold through a sell order. */
export const netSellOrder = (price: number, premium: boolean): number =>
  price * (1 - salesTax(premium) - SETUP_FEE);

/** Silver received for one item sold straight into a buy order (Black Market): sales tax only, no listing fee. */
export const netInstantSale = (price: number, premium: boolean): number => price * (1 - salesTax(premium));

/** Nutrition used by a craft per point of item value (patch notes relayed by community guides, not reconfirmed). */
export const NUTRITION_PER_VALUE = 0.1125;

/**
 * Station fee of one craft: the stations charge silver per 100 nutrition consumed, and the
 * nutrition follows from the item value of what is crafted.
 */
export const stationFee = (itemValue: number, silverPer100Nutrition: number): number =>
  (itemValue * NUTRITION_PER_VALUE * silverPer100Nutrition) / 100;

/** Silver the ingredients of one craft cost, the expected return taken off the returnable ones. */
export const ingredientCost = (lines: readonly { count: number; unitPrice: number; returnable: boolean }[], rate: number): number =>
  lines.reduce((sum, line) => sum + line.count * line.unitPrice * (line.returnable ? 1 - rate : 1), 0);

/**
 * Local production bonus of a city for a crafting category.
 * Base city bonus (crafting, or refining for resources) plus the category bonus when the city specialises in it.
 * `daily` takes any other bonus added on top: event of the day, Focus.
 */
export function productionBonus(city: CityBonus, category: string | null, daily = 0, refining = false): number {
  const specialisation = category ? (city.categories[category] ?? 0) : 0;
  return (refining ? city.refining : city.crafting) + specialisation + daily;
}

/** Share of ingredients given back: 1 - 1 / (1 + production bonus). */
export const returnRate = (bonus: number): number => (bonus <= 0 ? 0 : 1 - 1 / (1 + bonus));
