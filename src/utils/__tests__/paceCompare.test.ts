import { describe, it, expect } from 'vitest';
import {
  paceForTargetTime,
  timeForPace,
  evaluateScenario,
  compareScenarios,
  buildPaceBand,
  predictEquivalentTimes,
  buildSplitDeltas,
} from '../paceCompare.ts';
import type { PaceScenario } from '../paceCompare.ts';

// Half marathon as measured by a GPX track: 22 pace entries, the last covering
// 0.1 km. 1:45:00 = 6300 s.
const HALF_KM = 21.1;
const HALF_TARGET = 6300;

function scenario(overrides: Partial<PaceScenario> = {}): PaceScenario {
  return {
    id: 'goal',
    label: 'Goal',
    targetTimeSeconds: HALF_TARGET,
    strategyId: 'even',
    color: '#1db954',
    ...overrides,
  };
}

function flatElevations(count: number): { gain: number; loss: number }[] {
  return Array.from({ length: count }, () => ({ gain: 0, loss: 0 }));
}

// ---------------------------------------------------------------------------
// paceForTargetTime
// ---------------------------------------------------------------------------

describe('paceForTargetTime', () => {
  it('splits a 40:00 10K into 4:00/km', () => {
    expect(paceForTargetTime(10, 2400)).toBe(4);
  });

  it('handles the partial last km of a 21.1 km route', () => {
    // 6300 / 60 / 21.1 = 4.9763...
    expect(paceForTargetTime(HALF_KM, HALF_TARGET)).toBeCloseTo(4.976303317535545, 10);
  });

  it('handles a sub-kilometer distance', () => {
    expect(paceForTargetTime(0.5, 150)).toBe(5);
  });

  it('returns 0 for zero distance', () => {
    expect(paceForTargetTime(0, 3600)).toBe(0);
  });

  it('returns 0 for negative distance', () => {
    expect(paceForTargetTime(-10, 3600)).toBe(0);
  });

  it('returns 0 for zero time', () => {
    expect(paceForTargetTime(10, 0)).toBe(0);
  });

  it('returns 0 for negative time', () => {
    expect(paceForTargetTime(10, -60)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// timeForPace
// ---------------------------------------------------------------------------

describe('timeForPace', () => {
  it('turns 5:00/km over 10 km into 3000 seconds', () => {
    expect(timeForPace(10, 5)).toBe(3000);
  });

  it('weights the partial last km of a 21.1 km route', () => {
    expect(timeForPace(HALF_KM, 5)).toBe(6330);
  });

  it('is the exact inverse of paceForTargetTime', () => {
    const pace = paceForTargetTime(HALF_KM, HALF_TARGET);
    expect(timeForPace(HALF_KM, pace)).toBeCloseTo(HALF_TARGET, 9);
  });

  it('returns 0 for zero distance', () => {
    expect(timeForPace(0, 5)).toBe(0);
  });

  it('returns 0 for negative distance', () => {
    expect(timeForPace(-5, 5)).toBe(0);
  });

  it('returns 0 for zero pace', () => {
    expect(timeForPace(10, 0)).toBe(0);
  });

  it('returns 0 for negative pace', () => {
    expect(timeForPace(10, -5)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// evaluateScenario: even split over a partial-km route
// ---------------------------------------------------------------------------

describe('evaluateScenario (even split, 21.1 km)', () => {
  const result = evaluateScenario(scenario(), HALF_KM);

  it('generates one pace entry per full and partial km', () => {
    expect(result.paces).toHaveLength(22);
    expect(result.splits).toHaveLength(22);
  });

  it('hits the target finish time', () => {
    expect(result.finishSeconds).toBeCloseTo(HALF_TARGET, 6);
  });

  it('weights the last split by the 0.1 km remainder', () => {
    expect(result.splits[21].segmentKm).toBeCloseTo(0.1, 9);
    expect(result.splits[21].segmentSeconds).toBeCloseTo(29.857819905213276, 6);
  });

  it('gives every full km a 1 km segment', () => {
    for (let i = 0; i < 21; i++) {
      expect(result.splits[i].segmentKm).toBe(1);
      expect(result.splits[i].segmentSeconds).toBeCloseTo(298.57819905213273, 6);
    }
  });

  it('numbers splits sequentially from 0', () => {
    for (let i = 0; i < result.splits.length; i++) {
      expect(result.splits[i].kmIndex).toBe(i);
    }
  });

  it('accumulates cumulativeSeconds up to the finish time', () => {
    expect(result.splits[0].cumulativeSeconds).toBeCloseTo(298.57819905213273, 6);
    expect(result.splits[20].cumulativeSeconds).toBeCloseTo(6270.142180094787, 6);
    expect(result.splits[21].cumulativeSeconds).toBeCloseTo(HALF_TARGET, 6);
  });

  it('has segment times that sum to the finish time', () => {
    const sum = result.splits.reduce((acc, s) => acc + s.segmentSeconds, 0);
    expect(sum).toBeCloseTo(result.finishSeconds, 6);
  });

  it('reports avgPaceMinPerKm as finishSeconds / 60 / totalDistanceKm', () => {
    expect(result.avgPaceMinPerKm).toBe(result.finishSeconds / 60 / HALF_KM);
    expect(result.avgPaceMinPerKm).toBeCloseTo(4.976303317535545, 9);
  });

  it('splits the halves evenly and reports no split difference', () => {
    expect(result.firstHalfSeconds).toBeCloseTo(3150, 6);
    expect(result.secondHalfSeconds).toBeCloseTo(3150, 6);
    expect(result.splitDifferenceSeconds).toBeCloseTo(0, 6);
  });

  it('reports the first km as both fastest and slowest when paces tie', () => {
    expect(result.fastestKm.kmIndex).toBe(0);
    expect(result.slowestKm.kmIndex).toBe(0);
    expect(result.fastestKm.paceMinPerKm).toBeCloseTo(4.976303317535545, 9);
    expect(result.slowestKm.paceMinPerKm).toBeCloseTo(4.976303317535545, 9);
  });

  it('carries the scenario through untouched', () => {
    expect(result.scenario.id).toBe('goal');
    expect(result.scenario.color).toBe('#1db954');
  });
});

// ---------------------------------------------------------------------------
// evaluateScenario: every normalising strategy still hits the target
// ---------------------------------------------------------------------------

describe('evaluateScenario target-time fidelity', () => {
  const strategyIds = ['even', 'negative', 'progressive', 'conservative'];
  const routes: { km: number; target: number }[] = [
    { km: 5, target: 1500 },
    { km: 10, target: 2700 },
    { km: HALF_KM, target: HALF_TARGET },
    { km: 42.195, target: 13500 },
    { km: 7.3, target: 2200 },
    { km: 1, target: 240 },
    { km: 0.4, target: 120 },
  ];

  for (const strategyId of strategyIds) {
    for (const route of routes) {
      it(`${strategyId} finishes ${route.km} km within 1 s of the target`, () => {
        const result = evaluateScenario(
          scenario({ strategyId, targetTimeSeconds: route.target }),
          route.km,
        );
        expect(Math.abs(result.finishSeconds - route.target)).toBeLessThan(1);
      });
    }
  }

  it('keeps the elevation strategy on target too', () => {
    const elevations = flatElevations(22);
    elevations[4] = { gain: 120, loss: 0 };
    elevations[17] = { gain: 0, loss: 90 };
    const result = evaluateScenario(
      scenario({ strategyId: 'elevation' }),
      HALF_KM,
      elevations,
    );
    expect(Math.abs(result.finishSeconds - HALF_TARGET)).toBeLessThan(1);
    // The climb is the slowest km, the descent the fastest.
    expect(result.slowestKm.kmIndex).toBe(4);
    expect(result.fastestKm.kmIndex).toBe(17);
  });

  it('falls back to an even split when the strategy needs elevation it has not got', () => {
    const withElevation = evaluateScenario(scenario({ strategyId: 'elevation' }), HALF_KM);
    const even = evaluateScenario(scenario({ strategyId: 'even' }), HALF_KM);
    expect(withElevation.paces).toEqual(even.paces);
  });
});

// ---------------------------------------------------------------------------
// evaluateScenario: split shape
// ---------------------------------------------------------------------------

describe('evaluateScenario split shape', () => {
  it('reports a negative split for the negative strategy', () => {
    const result = evaluateScenario(scenario({ strategyId: 'negative' }), HALF_KM);
    expect(result.splitDifferenceSeconds).toBeLessThan(0);
    expect(result.secondHalfSeconds).toBeLessThan(result.firstHalfSeconds);
    expect(result.firstHalfSeconds + result.secondHalfSeconds).toBeCloseTo(
      result.finishSeconds,
      6,
    );
  });

  it('reports a negative split for the progressive strategy', () => {
    const result = evaluateScenario(scenario({ strategyId: 'progressive' }), HALF_KM);
    expect(result.splitDifferenceSeconds).toBeLessThan(0);
    expect(result.fastestKm.kmIndex).toBe(21);
    expect(result.slowestKm.kmIndex).toBe(0);
  });

  it('reports a negative split for the conservative strategy', () => {
    const result = evaluateScenario(scenario({ strategyId: 'conservative' }), HALF_KM);
    expect(result.splitDifferenceSeconds).toBeLessThan(0);
  });

  it('interpolates inside the km that straddles halfway on a 3 km route', () => {
    const result = evaluateScenario(
      scenario({ strategyId: 'progressive', targetTimeSeconds: 900 }),
      3,
    );
    const expected =
      result.splits[0].cumulativeSeconds + 0.5 * result.splits[1].segmentSeconds;
    expect(result.firstHalfSeconds).toBeCloseTo(expected, 9);
    // It must not snap to a km boundary.
    expect(result.firstHalfSeconds).not.toBeCloseTo(result.splits[0].cumulativeSeconds, 3);
    expect(result.firstHalfSeconds).not.toBeCloseTo(result.splits[1].cumulativeSeconds, 3);
  });

  it('interpolates 0.55 into km 11 of a 21.1 km route', () => {
    const result = evaluateScenario(scenario({ strategyId: 'progressive' }), HALF_KM);
    const expected =
      result.splits[9].cumulativeSeconds + 0.55 * result.splits[10].segmentSeconds;
    expect(result.firstHalfSeconds).toBeCloseTo(expected, 9);
  });

  it('handles a route shorter than one kilometer', () => {
    const result = evaluateScenario(scenario({ targetTimeSeconds: 150 }), 0.5);
    expect(result.splits).toHaveLength(1);
    expect(result.splits[0].segmentKm).toBe(0.5);
    expect(result.finishSeconds).toBeCloseTo(150, 9);
    expect(result.avgPaceMinPerKm).toBeCloseTo(5, 9);
    expect(result.firstHalfSeconds).toBeCloseTo(75, 9);
    expect(result.secondHalfSeconds).toBeCloseTo(75, 9);
  });
});

// ---------------------------------------------------------------------------
// evaluateScenario: degenerate input
// ---------------------------------------------------------------------------

describe('evaluateScenario degenerate input', () => {
  it('falls back to the even split for an unknown strategy id', () => {
    const unknown = evaluateScenario(scenario({ strategyId: 'no-such-strategy' }), HALF_KM);
    const even = evaluateScenario(scenario({ strategyId: 'even' }), HALF_KM);
    expect(unknown.paces).toEqual(even.paces);
    expect(unknown.finishSeconds).toBe(even.finishSeconds);
    expect(unknown.splitDifferenceSeconds).toBeCloseTo(0, 6);
  });

  it('falls back to the even split for an empty strategy id', () => {
    const result = evaluateScenario(scenario({ strategyId: '' }), 10);
    expect(result.paces).toHaveLength(10);
    expect(result.splitDifferenceSeconds).toBeCloseTo(0, 6);
  });

  it('returns a zeroed result for zero distance', () => {
    const input = scenario();
    const result = evaluateScenario(input, 0);
    expect(result.paces).toEqual([]);
    expect(result.splits).toEqual([]);
    expect(result.finishSeconds).toBe(0);
    expect(result.avgPaceMinPerKm).toBe(0);
    expect(result.firstHalfSeconds).toBe(0);
    expect(result.secondHalfSeconds).toBe(0);
    expect(result.splitDifferenceSeconds).toBe(0);
    expect(result.fastestKm).toEqual({ kmIndex: -1, paceMinPerKm: 0 });
    expect(result.slowestKm).toEqual({ kmIndex: -1, paceMinPerKm: 0 });
    expect(result.scenario).toBe(input);
  });

  it('returns a zeroed result for negative distance', () => {
    expect(evaluateScenario(scenario(), -5).splits).toEqual([]);
  });

  it('returns a zeroed result for zero target time', () => {
    const result = evaluateScenario(scenario({ targetTimeSeconds: 0 }), HALF_KM);
    expect(result.finishSeconds).toBe(0);
    expect(result.paces).toEqual([]);
  });

  it('returns a zeroed result for negative target time', () => {
    expect(evaluateScenario(scenario({ targetTimeSeconds: -60 }), HALF_KM).splits).toEqual(
      [],
    );
  });

  it('returns a zeroed result for a non-finite distance', () => {
    expect(evaluateScenario(scenario(), Number.NaN).finishSeconds).toBe(0);
    expect(evaluateScenario(scenario(), Number.POSITIVE_INFINITY).finishSeconds).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// compareScenarios
// ---------------------------------------------------------------------------

describe('compareScenarios', () => {
  const goal = scenario({ id: 'goal', label: 'Goal', targetTimeSeconds: 6300 });
  const safe = scenario({ id: 'safe', label: 'Safe', targetTimeSeconds: 6600 });
  const stretch = scenario({ id: 'stretch', label: 'Stretch', targetTimeSeconds: 6000 });

  it('evaluates every scenario in order', () => {
    const cmp = compareScenarios([goal, safe, stretch], HALF_KM);
    expect(cmp.results).toHaveLength(3);
    expect(cmp.results.map((r) => r.scenario.id)).toEqual(['goal', 'safe', 'stretch']);
  });

  it('measures deltas against the first scenario', () => {
    const cmp = compareScenarios([goal, safe, stretch], HALF_KM);
    expect(cmp.deltasVsBaseline[0]).toBe(0);
    expect(cmp.deltasVsBaseline[1]).toBeCloseTo(300, 6);
    expect(cmp.deltasVsBaseline[2]).toBeCloseTo(-300, 6);
  });

  it('finds the fastest and slowest scenario', () => {
    const cmp = compareScenarios([goal, safe, stretch], HALF_KM);
    expect(cmp.fastestIndex).toBe(2);
    expect(cmp.slowestIndex).toBe(1);
  });

  it('resolves ties to the earliest scenario', () => {
    const cmp = compareScenarios([goal, scenario({ id: 'twin' })], HALF_KM);
    expect(cmp.deltasVsBaseline).toEqual([0, 0]);
    expect(cmp.fastestIndex).toBe(0);
    expect(cmp.slowestIndex).toBe(0);
  });

  it('handles a single scenario', () => {
    const cmp = compareScenarios([goal], HALF_KM);
    expect(cmp.deltasVsBaseline).toEqual([0]);
    expect(cmp.fastestIndex).toBe(0);
    expect(cmp.slowestIndex).toBe(0);
  });

  it('returns empty arrays and index -1 for an empty scenario list', () => {
    const cmp = compareScenarios([], HALF_KM);
    expect(cmp.results).toEqual([]);
    expect(cmp.deltasVsBaseline).toEqual([]);
    expect(cmp.fastestIndex).toBe(-1);
    expect(cmp.slowestIndex).toBe(-1);
  });

  it('zeroes every result for a zero-distance route', () => {
    const cmp = compareScenarios([goal, safe], 0);
    expect(cmp.results.map((r) => r.finishSeconds)).toEqual([0, 0]);
    expect(cmp.deltasVsBaseline).toEqual([0, 0]);
    expect(cmp.fastestIndex).toBe(0);
    expect(cmp.slowestIndex).toBe(0);
  });

  it('passes elevation data through to each scenario', () => {
    const elevations = flatElevations(22);
    elevations[3] = { gain: 200, loss: 0 };
    const cmp = compareScenarios(
      [scenario({ strategyId: 'elevation' })],
      HALF_KM,
      elevations,
    );
    expect(cmp.results[0].slowestKm.kmIndex).toBe(3);
  });

  it('mixes strategies without disturbing the finish times', () => {
    const cmp = compareScenarios(
      [
        scenario({ id: 'a', strategyId: 'even' }),
        scenario({ id: 'b', strategyId: 'negative' }),
        scenario({ id: 'c', strategyId: 'conservative' }),
      ],
      HALF_KM,
    );
    for (const delta of cmp.deltasVsBaseline) {
      expect(Math.abs(delta)).toBeLessThan(1);
    }
  });
});

// ---------------------------------------------------------------------------
// buildPaceBand
// ---------------------------------------------------------------------------

describe('buildPaceBand', () => {
  it('builds 9 rows centred on the given pace by default', () => {
    const band = buildPaceBand(HALF_KM, 5);
    expect(band).toHaveLength(9);
    expect(band[4].paceMinPerKm).toBe(5);
    expect(band[4].paceLabel).toBe('5:00');
    expect(band[4].finishSeconds).toBe(6330);
    expect(band[4].finishLabel).toBe('1:45:30');
  });

  it('runs from fast to slow in 5-second steps', () => {
    const band = buildPaceBand(HALF_KM, 5);
    expect(band[0].paceLabel).toBe('4:40');
    expect(band[0].finishLabel).toBe('1:38:28');
    expect(band[8].paceLabel).toBe('5:20');
    expect(band[8].finishSeconds).toBeCloseTo(6752, 6);
    expect(band[8].finishLabel).toBe('1:52:32');

    for (let i = 1; i < band.length; i++) {
      expect(band[i].paceMinPerKm).toBeGreaterThan(band[i - 1].paceMinPerKm);
      expect(band[i].finishSeconds).toBeGreaterThan(band[i - 1].finishSeconds);
      expect(band[i].paceMinPerKm - band[i - 1].paceMinPerKm).toBeCloseTo(5 / 60, 9);
    }
  });

  it('honours a custom step and row count', () => {
    const band = buildPaceBand(10, 4.5, 10, 5);
    expect(band).toHaveLength(5);
    expect(band[2].paceMinPerKm).toBe(4.5);
    expect(band[0].paceLabel).toBe('4:10');
    expect(band[4].paceLabel).toBe('4:50');
    expect(band[2].finishSeconds).toBe(2700);
    expect(band[2].finishLabel).toBe('0:45:00');
  });

  it('returns just the centre row for rowCount 1', () => {
    const band = buildPaceBand(10, 5, 5, 1);
    expect(band).toHaveLength(1);
    expect(band[0].paceMinPerKm).toBe(5);
  });

  it('puts the centre row at index rowCount/2 for an even row count', () => {
    const band = buildPaceBand(10, 5, 5, 8);
    expect(band).toHaveLength(8);
    expect(band[4].paceMinPerKm).toBe(5);
  });

  it('drops rows whose pace would fall to zero or below', () => {
    // Centre 0.5 min/km with 30 s steps: offsets -2.0 .. +2.0 min/km, so the
    // four rows at or below 0 min/km are dropped.
    const band = buildPaceBand(10, 0.5, 30, 9);
    expect(band).toHaveLength(5);
    expect(band[0].paceMinPerKm).toBeCloseTo(0.5, 9);
    expect(band[4].paceMinPerKm).toBeCloseTo(2.5, 9);
  });

  it('returns an empty array for zero or negative distance', () => {
    expect(buildPaceBand(0, 5)).toEqual([]);
    expect(buildPaceBand(-1, 5)).toEqual([]);
  });

  it('returns an empty array for zero or negative centre pace', () => {
    expect(buildPaceBand(10, 0)).toEqual([]);
    expect(buildPaceBand(10, -5)).toEqual([]);
  });

  it('returns an empty array for zero or negative step', () => {
    expect(buildPaceBand(10, 5, 0)).toEqual([]);
    expect(buildPaceBand(10, 5, -5)).toEqual([]);
  });

  it('returns an empty array for zero or negative row count', () => {
    expect(buildPaceBand(10, 5, 5, 0)).toEqual([]);
    expect(buildPaceBand(10, 5, 5, -3)).toEqual([]);
  });

  it('floors a fractional row count', () => {
    expect(buildPaceBand(10, 5, 5, 4.9)).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// predictEquivalentTimes
// ---------------------------------------------------------------------------

describe('predictEquivalentTimes', () => {
  it('predicts the standard distances from a 40:00 10K', () => {
    const rows = predictEquivalentTimes(10, 2400);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.label)).toEqual(['5K', '10K', 'Half marathon', 'Marathon']);
    expect(rows.map((r) => r.distanceKm)).toEqual([5, 10, 21.0975, 42.195]);

    expect(rows[0].timeSeconds).toBeCloseTo(1151.1169431903172, 6);
    expect(rows[1].timeSeconds).toBeCloseTo(2400, 9);
    expect(rows[2].timeSeconds).toBeCloseTo(5295.367394564456, 6);
    expect(rows[3].timeSeconds).toBeCloseTo(11040.478399815805, 6);
  });

  it('reports pace per km for each row', () => {
    const rows = predictEquivalentTimes(10, 2400);
    expect(rows[0].paceMinPerKm).toBeCloseTo(3.837056477301057, 9);
    expect(rows[1].paceMinPerKm).toBeCloseTo(4, 9);
    expect(rows[2].paceMinPerKm).toBeCloseTo(4.1832503018244305, 9);
    expect(rows[3].paceMinPerKm).toBeCloseTo(4.360895208680256, 9);
    for (const row of rows) {
      expect(row.paceMinPerKm).toBeCloseTo(row.timeSeconds / 60 / row.distanceKm, 9);
    }
  });

  it('returns the input time unchanged at the input distance', () => {
    const rows = predictEquivalentTimes(5, 1200);
    expect(rows[0].distanceKm).toBe(5);
    expect(rows[0].timeSeconds).toBe(1200);
    expect(rows[0].paceMinPerKm).toBe(4);
  });

  it('gets slower per km as the distance grows', () => {
    const rows = predictEquivalentTimes(10, 2400);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].timeSeconds).toBeGreaterThan(rows[i - 1].timeSeconds);
      expect(rows[i].paceMinPerKm).toBeGreaterThan(rows[i - 1].paceMinPerKm);
    }
  });

  it('adds a row for a non-standard input distance', () => {
    const rows = predictEquivalentTimes(15, 3600);
    expect(rows).toHaveLength(5);
    const own = rows.find((r) => r.distanceKm === 15);
    expect(own).toBeDefined();
    expect(own?.label).toBe('15 km');
    expect(own?.timeSeconds).toBe(3600);
    expect(own?.paceMinPerKm).toBeCloseTo(4, 9);
    expect(rows.map((r) => r.distanceKm)).toEqual([5, 10, 15, 21.0975, 42.195]);
  });

  it('treats a 21.1 km GPX track as the half marathon', () => {
    const rows = predictEquivalentTimes(HALF_KM, HALF_TARGET);
    expect(rows).toHaveLength(4);
    expect(rows[2].label).toBe('Half marathon');
    expect(rows[2].timeSeconds).toBeCloseTo(6299.208770585053, 6);
  });

  it('adds a row once the distance is more than 50 m off a standard', () => {
    const rows = predictEquivalentTimes(10.06, 2400);
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.label)).toContain('10.06 km');
  });

  it('trims a long decimal in the generated label', () => {
    const rows = predictEquivalentTimes(12.3456, 3600);
    expect(rows.map((r) => r.label)).toContain('12.35 km');
  });

  it('returns an empty array for zero or negative distance', () => {
    expect(predictEquivalentTimes(0, 2400)).toEqual([]);
    expect(predictEquivalentTimes(-10, 2400)).toEqual([]);
  });

  it('returns an empty array for zero or negative time', () => {
    expect(predictEquivalentTimes(10, 0)).toEqual([]);
    expect(predictEquivalentTimes(10, -60)).toEqual([]);
  });

  it('is self-consistent: predicting back gives the original time', () => {
    const half = predictEquivalentTimes(10, 2400)[2];
    const back = predictEquivalentTimes(half.distanceKm, half.timeSeconds)[1];
    expect(back.distanceKm).toBe(10);
    expect(back.timeSeconds).toBeCloseTo(2400, 6);
  });
});

// ---------------------------------------------------------------------------
// buildSplitDeltas
// ---------------------------------------------------------------------------

describe('buildSplitDeltas', () => {
  const baseline = evaluateScenario(scenario({ id: 'goal' }), HALF_KM);

  it('reports a growing gap against a slower even scenario', () => {
    const slower = evaluateScenario(
      scenario({ id: 'safe', targetTimeSeconds: 6600 }),
      HALF_KM,
    );
    const deltas = buildSplitDeltas(baseline, slower);

    expect(deltas).toHaveLength(22);
    expect(deltas[0].kmIndex).toBe(0);
    expect(deltas[0].cumulativeDeltaSeconds).toBeCloseTo(14.218009478672968, 6);
    expect(deltas[21].cumulativeDeltaSeconds).toBeCloseTo(300, 6);

    for (let i = 1; i < deltas.length; i++) {
      expect(deltas[i].cumulativeDeltaSeconds).toBeGreaterThan(
        deltas[i - 1].cumulativeDeltaSeconds,
      );
    }
  });

  it('reports negative deltas for a faster scenario', () => {
    const faster = evaluateScenario(
      scenario({ id: 'stretch', targetTimeSeconds: 6000 }),
      HALF_KM,
    );
    const deltas = buildSplitDeltas(baseline, faster);
    expect(deltas[0].cumulativeDeltaSeconds).toBeLessThan(0);
    expect(deltas[21].cumulativeDeltaSeconds).toBeCloseTo(-300, 6);
  });

  it('shows a negative-split scenario behind early and level at the finish', () => {
    const negative = evaluateScenario(scenario({ strategyId: 'negative' }), HALF_KM);
    const deltas = buildSplitDeltas(baseline, negative);
    expect(deltas[0].cumulativeDeltaSeconds).toBeGreaterThan(0);
    expect(Math.abs(deltas[21].cumulativeDeltaSeconds)).toBeLessThan(1);
  });

  it('is all zeroes against itself', () => {
    const deltas = buildSplitDeltas(baseline, baseline);
    for (const delta of deltas) {
      expect(delta.cumulativeDeltaSeconds).toBe(0);
    }
  });

  it('only covers the kilometers both scenarios share', () => {
    const shorter = evaluateScenario(scenario({ targetTimeSeconds: 1500 }), 5);
    const deltas = buildSplitDeltas(baseline, shorter);
    expect(deltas).toHaveLength(5);
    expect(deltas.map((d) => d.kmIndex)).toEqual([0, 1, 2, 3, 4]);
  });

  it('returns an empty array when the baseline has no splits', () => {
    const empty = evaluateScenario(scenario(), 0);
    expect(buildSplitDeltas(empty, baseline)).toEqual([]);
  });

  it('returns an empty array when the other scenario has no splits', () => {
    const empty = evaluateScenario(scenario(), 0);
    expect(buildSplitDeltas(baseline, empty)).toEqual([]);
  });

  it('returns an empty array when both are empty', () => {
    const empty = evaluateScenario(scenario(), -1);
    expect(buildSplitDeltas(empty, empty)).toEqual([]);
  });
});
