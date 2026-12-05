/** Chance of each quality (Normal to Masterpiece) for a single craft roll. */
export const BASE_QUALITY_CHANCES: readonly number[] = [0.689, 0.25, 0.05, 0.01, 0.001];

export const QUALITY_NAMES = ["Normal", "Good", "Outstanding", "Excellent", "Masterpiece"] as const;

/** Quality bonus points that give one extra roll. */
export const POINTS_PER_ROLL = 100;

/** Presets for the quality bonus, in points. The maximum one matches published player estimates. */
export const QUALITY_BONUS_PRESETS = { none: 0, mid: 500, max: 1000 } as const;

/**
 * Distribution of the crafted quality for a quality bonus given in points.
 * The result is the best of (1 + bonus / 100) rolls; a fractional part means one
 * more roll with that probability. Index 0 is Normal, index 4 is Masterpiece.
 */
export function qualityDistribution(bonusPoints: number): number[] {
  const total = BASE_QUALITY_CHANCES.reduce((a, b) => a + b, 0);
  const cdf: number[] = [];
  let acc = 0;
  for (const chance of BASE_QUALITY_CHANCES) {
    acc += chance / total;
    cdf.push(Math.min(1, acc));
  }

  const rolls = 1 + Math.max(0, bonusPoints) / POINTS_PER_ROLL;
  const low = Math.floor(rolls);
  const fraction = rolls - low;

  const bestOf = (k: number): number[] => cdf.map((f, i) => f ** k - (i === 0 ? 0 : (cdf[i - 1] as number) ** k));
  const a = bestOf(low);
  const b = bestOf(low + 1);
  return a.map((p, i) => (1 - fraction) * p + fraction * (b[i] as number));
}
