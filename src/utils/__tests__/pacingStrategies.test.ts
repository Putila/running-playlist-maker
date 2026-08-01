import { describe, it, expect } from 'vitest';
import {
  pacingStrategies,
  getStrategyById,
} from '../pacingStrategies.ts';
import { calculateSegmentTime } from '../pace.ts';
import enPace from '../../i18n/locales/en/pace.json';
import fiPace from '../../i18n/locales/fi/pace.json';

/**
 * Helper: calculate total time from paces and totalKm.
 */
function totalTimeFromPaces(
  paces: { kmIndex: number; paceMinPerKm: number }[],
  totalKm: number,
): number {
  let total = 0;
  paces.forEach((p, i) => {
    const isLast = i === paces.length - 1;
    const segKm = isLast ? (totalKm - Math.floor(totalKm) || 1) : 1;
    total += calculateSegmentTime(segKm * 1000, p.paceMinPerKm);
  });
  return total;
}

/**
 * Resolve a dotted key inside a locale file. The key fields carry the full
 * 'pace.' prefix that t() needs, which the namespace file itself does not have.
 */
function lookup(bundle: unknown, key: string): unknown {
  return key
    .replace(/^pace\./, '')
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      bundle,
    );
}

// ---------------------------------------------------------------------------
// Identity: ids are persisted, and the display text is translated
// ---------------------------------------------------------------------------

describe('Strategy identity', () => {
  it('keeps the ids that localStorage and the e2e tests depend on', () => {
    expect(pacingStrategies.map((s) => s.id)).toEqual([
      'even',
      'negative',
      'progressive',
      'conservative',
      'elevation',
    ]);
  });

  it('names each strategy by translation key, derived from its id', () => {
    for (const strategy of pacingStrategies) {
      expect(strategy.nameKey).toBe(`pace.strategies.${strategy.id}.name`);
      expect(strategy.descriptionKey).toBe(
        `pace.strategies.${strategy.id}.description`,
      );
    }
  });

  it('resolves every key in both locales', () => {
    for (const strategy of pacingStrategies) {
      for (const key of [strategy.nameKey, strategy.descriptionKey]) {
        expect(typeof lookup(enPace, key), `en ${key}`).toBe('string');
        expect(typeof lookup(fiPace, key), `fi ${key}`).toBe('string');
      }
    }
  });
});

// ---------------------------------------------------------------------------
// General tests for all strategies
// ---------------------------------------------------------------------------

describe('All pacing strategies', () => {
  const totalKm = 21.1;
  const targetPace = 5.0; // 5:00/km
  const expectedCount = Math.ceil(totalKm); // 22

  for (const strategy of pacingStrategies) {
    if (strategy.requiresElevation) continue; // tested separately

    describe(strategy.id, () => {
      it(`generates correct number of PaceEntry items for ${totalKm}km`, () => {
        const paces = strategy.generate(totalKm, targetPace);
        expect(paces).toHaveLength(expectedCount);
      });

      it('all entries have sequential kmIndex values', () => {
        const paces = strategy.generate(totalKm, targetPace);
        for (let i = 0; i < paces.length; i++) {
          expect(paces[i].kmIndex).toBe(i);
        }
      });

      it('preserves target total time within 1 second tolerance', () => {
        const paces = strategy.generate(totalKm, targetPace);
        const actualTime = totalTimeFromPaces(paces, totalKm);
        // Expected: totalKm * targetPace * 60 seconds
        const expectedTime = totalKm * targetPace * 60;
        expect(Math.abs(actualTime - expectedTime)).toBeLessThanOrEqual(1);
      });
    });
  }
});

// ---------------------------------------------------------------------------
// Even Split specifics
// ---------------------------------------------------------------------------

describe('Even Split strategy', () => {
  const strategy = getStrategyById('even')!;

  it('all paces are equal to target pace', () => {
    const paces = strategy.generate(10, 5.0);
    for (const p of paces) {
      expect(p.paceMinPerKm).toBeCloseTo(5.0, 10);
    }
  });

  it('works for partial km distance', () => {
    const paces = strategy.generate(5.3, 5.0);
    expect(paces).toHaveLength(6);
    for (const p of paces) {
      expect(p.paceMinPerKm).toBeCloseTo(5.0, 10);
    }
  });
});

// ---------------------------------------------------------------------------
// Negative Split specifics
// ---------------------------------------------------------------------------

describe('Negative Split strategy', () => {
  const strategy = getStrategyById('negative')!;

  it('second half is strictly faster (lower pace) than first half', () => {
    const paces = strategy.generate(20, 5.0);
    const half = Math.floor(paces.length / 2);
    const firstHalfAvg =
      paces.slice(0, half).reduce((s, p) => s + p.paceMinPerKm, 0) / half;
    const secondHalfAvg =
      paces.slice(half).reduce((s, p) => s + p.paceMinPerKm, 0) /
      (paces.length - half);
    expect(secondHalfAvg).toBeLessThan(firstHalfAvg);
  });
});

// ---------------------------------------------------------------------------
// Progressive Build specifics
// ---------------------------------------------------------------------------

describe('Progressive Build strategy', () => {
  const strategy = getStrategyById('progressive')!;

  it('has monotonically decreasing paces (getting faster)', () => {
    const paces = strategy.generate(15, 5.0);
    for (let i = 1; i < paces.length; i++) {
      expect(paces[i].paceMinPerKm).toBeLessThanOrEqual(
        paces[i - 1].paceMinPerKm + 0.001,
      ); // small tolerance for floating point
    }
  });
});

// ---------------------------------------------------------------------------
// Conservative Start specifics
// ---------------------------------------------------------------------------

describe('Conservative Start strategy', () => {
  const strategy = getStrategyById('conservative')!;

  it('first third is slowest, last third is fastest', () => {
    const paces = strategy.generate(21, 5.0);
    const firstThird = Math.floor(paces.length / 3);
    const secondThird = Math.floor((2 * paces.length) / 3);

    const avgFirst =
      paces.slice(0, firstThird).reduce((s, p) => s + p.paceMinPerKm, 0) /
      firstThird;
    const avgLast =
      paces.slice(secondThird).reduce((s, p) => s + p.paceMinPerKm, 0) /
      (paces.length - secondThird);

    expect(avgFirst).toBeGreaterThan(avgLast);
  });
});

// ---------------------------------------------------------------------------
// Elevation Adjusted specifics
// ---------------------------------------------------------------------------

describe('Elevation Adjusted strategy', () => {
  const strategy = getStrategyById('elevation')!;

  it('generates correct number of entries', () => {
    const elevations = Array.from({ length: 10 }, () => ({
      gain: 20,
      loss: 10,
    }));
    const paces = strategy.generate(10, 5.0, elevations);
    expect(paces).toHaveLength(10);
  });

  it('preserves total time within 1 second tolerance', () => {
    const elevations = Array.from({ length: 10 }, (_, i) => ({
      gain: i < 5 ? 50 : 5,
      loss: i < 5 ? 5 : 50,
    }));
    const totalKm = 10;
    const targetPace = 5.0;
    const paces = strategy.generate(totalKm, targetPace, elevations);
    const actualTime = totalTimeFromPaces(paces, totalKm);
    const expectedTime = totalKm * targetPace * 60;
    expect(Math.abs(actualTime - expectedTime)).toBeLessThanOrEqual(1);
  });

  it('falls back to even split when no elevation data', () => {
    const paces = strategy.generate(10, 5.0);
    for (const p of paces) {
      expect(p.paceMinPerKm).toBeCloseTo(5.0, 10);
    }
  });

  it('uphill km gets slower pace than downhill km', () => {
    const elevations = [
      { gain: 100, loss: 0 },  // big uphill
      { gain: 0, loss: 100 },  // big downhill
    ];
    const paces = strategy.generate(2, 5.0, elevations);
    expect(paces[0].paceMinPerKm).toBeGreaterThan(paces[1].paceMinPerKm);
  });
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe('Edge cases', () => {
  it('handles 1km route', () => {
    for (const strategy of pacingStrategies) {
      if (strategy.requiresElevation) continue;
      const paces = strategy.generate(1, 5.0);
      expect(paces).toHaveLength(1);
      expect(paces[0].kmIndex).toBe(0);
      // For a 1km even route, total time should be ~300s
      const time = totalTimeFromPaces(paces, 1);
      expect(Math.abs(time - 300)).toBeLessThanOrEqual(1);
    }
  });

  it('handles partial km (0.5km route)', () => {
    for (const strategy of pacingStrategies) {
      if (strategy.requiresElevation) continue;
      const paces = strategy.generate(0.5, 5.0);
      expect(paces).toHaveLength(1);
      expect(paces[0].kmIndex).toBe(0);
    }
  });

  it('getStrategyById returns undefined for unknown id', () => {
    expect(getStrategyById('unknown')).toBeUndefined();
  });

  it('getStrategyById returns the correct strategy', () => {
    const even = getStrategyById('even');
    expect(even).toBeDefined();
    expect(even!.id).toBe('even');
  });
});
