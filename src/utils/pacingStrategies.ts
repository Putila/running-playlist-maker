import type { PaceEntry } from '../types/index.ts';

/**
 * The strategy ids, which are also the translation sub-keys. Spelling them out
 * as a union is what keeps `nameKey` a literal type, so a typo in a key is a
 * compile error rather than a raw key rendered on the strategy card.
 */
type StrategyId =
  | 'even'
  | 'negative'
  | 'progressive'
  | 'conservative'
  | 'elevation';

export interface PacingStrategy {
  /** Persisted in localStorage and asserted in e2e tests. Never rename these. */
  id: string;
  /** Translation key for the strategy's display name. */
  nameKey: `pace.strategies.${StrategyId}.name`;
  /** Translation key for the one-line description shown under the name. */
  descriptionKey: `pace.strategies.${StrategyId}.description`;
  /** Whether this strategy requires elevation data */
  requiresElevation?: boolean;
  generate(
    totalKm: number,
    targetPaceMinPerKm: number,
    elevations?: { gain: number; loss: number }[],
  ): PaceEntry[];
}

/**
 * Normalize an array of raw pace adjustments so the weighted average equals
 * exactly the targetPace. The last km may be partial, so we weight by distance.
 */
function normalizeToTarget(
  rawPaces: number[],
  totalKm: number,
  targetPace: number,
): number[] {
  const count = rawPaces.length;
  // Calculate weighted sum using actual km distances
  let weightedSum = 0;
  let totalWeight = 0;
  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const segKm = isLast ? (totalKm - Math.floor(totalKm) || 1) : 1;
    weightedSum += rawPaces[i] * segKm;
    totalWeight += segKm;
  }
  const currentAvg = weightedSum / totalWeight;
  const offset = targetPace - currentAvg;
  return rawPaces.map((p) => p + offset);
}

// ---------------------------------------------------------------------------
// Strategy: Even Split
// ---------------------------------------------------------------------------
const evenSplit: PacingStrategy = {
  id: 'even',
  nameKey: 'pace.strategies.even.name',
  descriptionKey: 'pace.strategies.even.description',
  generate(totalKm: number, targetPace: number): PaceEntry[] {
    const count = Math.ceil(totalKm);
    const paces: PaceEntry[] = [];
    for (let i = 0; i < count; i++) {
      paces.push({ kmIndex: i, paceMinPerKm: targetPace });
    }
    return paces;
  },
};

// ---------------------------------------------------------------------------
// Strategy: Negative Split
// ---------------------------------------------------------------------------
const negativeSplit: PacingStrategy = {
  id: 'negative',
  nameKey: 'pace.strategies.negative.name',
  descriptionKey: 'pace.strategies.negative.description',
  generate(totalKm: number, targetPace: number): PaceEntry[] {
    const count = Math.ceil(totalKm);
    const halfPoint = Math.floor(count / 2);
    // First half: +5-10s/km slower, second half: -5-10s/km faster
    // We'll use a linear ramp: first km gets +10s, last km gets -10s
    const maxOffsetMin = 10 / 60; // 10 seconds in minutes
    const rawPaces: number[] = [];

    for (let i = 0; i < count; i++) {
      let offset: number;
      if (i < halfPoint) {
        // First half: interpolate from +10s to +5s
        const t = halfPoint > 1 ? i / (halfPoint - 1) : 0;
        offset = (maxOffsetMin * (1 - t * 0.5));
      } else {
        // Second half: interpolate from -5s to -10s
        const remaining = count - halfPoint;
        const t = remaining > 1 ? (i - halfPoint) / (remaining - 1) : 0;
        offset = -(maxOffsetMin * (0.5 + t * 0.5));
      }
      rawPaces.push(targetPace + offset);
    }

    const normalized = normalizeToTarget(rawPaces, totalKm, targetPace);
    return normalized.map((p, i) => ({ kmIndex: i, paceMinPerKm: p }));
  },
};

// ---------------------------------------------------------------------------
// Strategy: Progressive Build
// ---------------------------------------------------------------------------
const progressiveBuild: PacingStrategy = {
  id: 'progressive',
  nameKey: 'pace.strategies.progressive.name',
  descriptionKey: 'pace.strategies.progressive.description',
  generate(totalKm: number, targetPace: number): PaceEntry[] {
    const count = Math.ceil(totalKm);
    // Start 15s/km slow, end 10s/km fast -> linear interpolation
    const startOffset = 15 / 60; // +15s in minutes
    const endOffset = -10 / 60; // -10s in minutes
    const rawPaces: number[] = [];

    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0;
      const offset = startOffset + t * (endOffset - startOffset);
      rawPaces.push(targetPace + offset);
    }

    const normalized = normalizeToTarget(rawPaces, totalKm, targetPace);
    return normalized.map((p, i) => ({ kmIndex: i, paceMinPerKm: p }));
  },
};

// ---------------------------------------------------------------------------
// Strategy: Conservative Start
// ---------------------------------------------------------------------------
const conservativeStart: PacingStrategy = {
  id: 'conservative',
  nameKey: 'pace.strategies.conservative.name',
  descriptionKey: 'pace.strategies.conservative.description',
  generate(totalKm: number, targetPace: number): PaceEntry[] {
    const count = Math.ceil(totalKm);
    const firstThird = Math.floor(count / 3);
    const secondThird = Math.floor((2 * count) / 3);
    const rawPaces: number[] = [];

    for (let i = 0; i < count; i++) {
      let offset: number;
      if (i < firstThird) {
        offset = 10 / 60; // +10s/km
      } else if (i < secondThird) {
        offset = 0; // on target pace
      } else {
        offset = -5 / 60; // -5s/km
      }
      rawPaces.push(targetPace + offset);
    }

    const normalized = normalizeToTarget(rawPaces, totalKm, targetPace);
    return normalized.map((p, i) => ({ kmIndex: i, paceMinPerKm: p }));
  },
};

// ---------------------------------------------------------------------------
// Strategy: Elevation Adjusted
// ---------------------------------------------------------------------------
const elevationAdjusted: PacingStrategy = {
  id: 'elevation',
  nameKey: 'pace.strategies.elevation.name',
  descriptionKey: 'pace.strategies.elevation.description',
  requiresElevation: true,
  generate(
    totalKm: number,
    targetPace: number,
    elevations?: { gain: number; loss: number }[],
  ): PaceEntry[] {
    const count = Math.ceil(totalKm);

    if (!elevations || elevations.length === 0) {
      // Fallback to even split if no elevation data
      return evenSplit.generate(totalKm, targetPace);
    }

    // +12s per 100m gain, -7s per 100m descent
    const rawPaces: number[] = [];
    for (let i = 0; i < count; i++) {
      const elev = i < elevations.length ? elevations[i] : { gain: 0, loss: 0 };
      const gainAdjust = (elev.gain / 100) * (12 / 60); // minutes
      const lossAdjust = (elev.loss / 100) * (7 / 60); // minutes
      rawPaces.push(targetPace + gainAdjust - lossAdjust);
    }

    const normalized = normalizeToTarget(rawPaces, totalKm, targetPace);
    return normalized.map((p, i) => ({ kmIndex: i, paceMinPerKm: p }));
  },
};

// ---------------------------------------------------------------------------
// Export all strategies
// ---------------------------------------------------------------------------

export const pacingStrategies: PacingStrategy[] = [
  evenSplit,
  negativeSplit,
  progressiveBuild,
  conservativeStart,
  elevationAdjusted,
];

export function getStrategyById(id: string): PacingStrategy | undefined {
  return pacingStrategies.find((s) => s.id === id);
}
