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

/**
 * Local production bonus of a city for a crafting category.
 * Base city bonus plus the category bonus when the city specialises in it.
 */
export function productionBonus(city: CityBonus, category: string | null, daily = 0): number {
  const specialisation = category ? (city.categories[category] ?? 0) : 0;
  return city.crafting + specialisation + daily;
}

/** Share of ingredients given back: 1 - 1 / (1 + production bonus). */
export const returnRate = (bonus: number): number => (bonus <= 0 ? 0 : 1 - 1 / (1 + bonus));
