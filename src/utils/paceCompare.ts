import type { PaceEntry } from '../types/index.ts';
import { formatPace, formatTotalTime, generateDefaultPaces } from './pace.ts';
import { getStrategyById } from './pacingStrategies.ts';
import {
  buildTimeTableFromPaces,
  distanceToTime,
  totalTimeFromTable,
} from './timing.ts';

/**
 * One pace plan the runner wants to weigh against the others: a target finish
 * time plus the pacing strategy used to spread that time over the route.
 */
export interface PaceScenario {
  id: string;
  label: string; // 'Goal', 'Safe', 'Stretch'
  targetTimeSeconds: number;
  strategyId: string; // an id from src/utils/pacingStrategies.ts
  color: string; // hex, for the chart
}

/**
 * One kilometer of a scenario. `segmentKm` is 1 for every entry except the
 * last, which carries the partial remainder of the route.
 */
export interface ScenarioSplit {
  kmIndex: number; // 0-based
  segmentKm: number; // 1, or the partial remainder for the last entry
  paceMinPerKm: number;
  segmentSeconds: number;
  cumulativeSeconds: number;
}

/**
 * A scenario worked out over a concrete route distance.
 */
export interface ScenarioResult {
  scenario: PaceScenario;
  paces: PaceEntry[];
  splits: ScenarioSplit[];
  finishSeconds: number;
  avgPaceMinPerKm: number;
  firstHalfSeconds: number;
  secondHalfSeconds: number;
  /** secondHalfSeconds - firstHalfSeconds. Negative means a negative split. */
  splitDifferenceSeconds: number;
  fastestKm: { kmIndex: number; paceMinPerKm: number };
  slowestKm: { kmIndex: number; paceMinPerKm: number };
}

/**
 * Several scenarios evaluated over the same route, in the order they were
 * given. `results[0]` is the baseline everything else is measured against.
 */
export interface ScenarioComparison {
  results: ScenarioResult[];
  /** Per-scenario delta in seconds against results[0].finishSeconds. */
  deltasVsBaseline: number[];
  fastestIndex: number;
  slowestIndex: number;
}

/** Strategy used when a scenario names a strategy id that does not exist. */
const FALLBACK_STRATEGY_ID = 'even';

/**
 * Riegel's fatigue exponent. 1.06 is the value from Pete Riegel's original
 * 1977 endurance-time model and is the standard choice for road racing.
 */
const RIEGEL_EXPONENT = 1.06;

/** Standard road-race distances used for equivalent-time predictions, in km. */
const STANDARD_RACE_DISTANCES_KM = [5, 10, 21.0975, 42.195];

/** Labels for STANDARD_RACE_DISTANCES_KM, index for index. */
const STANDARD_RACE_LABELS = ['5K', '10K', 'Half marathon', 'Marathon'];

/**
 * How close, in km, an input distance must sit to a standard distance before it
 * is treated as that race rather than getting its own extra row.
 */
const DISTANCE_MATCH_TOLERANCE_KM = 0.05;

/** Default gap between adjacent rows of a pace band, in seconds per km. */
const DEFAULT_BAND_STEP_SECONDS = 5;

/** Default number of rows in a pace band. */
const DEFAULT_BAND_ROW_COUNT = 9;

/**
 * Sentinel kilometer index used when a result has no splits at all.
 */
const NO_KM_INDEX = -1;

/**
 * A zeroed result for degenerate input. `fastestKm` and `slowestKm` carry
 * kmIndex -1 because no kilometer exists to point at.
 */
function emptyResult(scenario: PaceScenario): ScenarioResult {
  return {
    scenario,
    paces: [],
    splits: [],
    finishSeconds: 0,
    avgPaceMinPerKm: 0,
    firstHalfSeconds: 0,
    secondHalfSeconds: 0,
    splitDifferenceSeconds: 0,
    fastestKm: { kmIndex: NO_KM_INDEX, paceMinPerKm: 0 },
    slowestKm: { kmIndex: NO_KM_INDEX, paceMinPerKm: 0 },
  };
}

/** True for finite numbers strictly greater than zero. */
function isPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * The even pace, in minutes per km, that covers `totalDistanceKm` in
 * `targetTimeSeconds`. Returns 0 for a non-positive distance or time.
 */
export function paceForTargetTime(
  totalDistanceKm: number,
  targetTimeSeconds: number,
): number {
  if (!isPositive(totalDistanceKm) || !isPositive(targetTimeSeconds)) return 0;
  return targetTimeSeconds / 60 / totalDistanceKm;
}

/**
 * The finish time, in seconds, for running `totalDistanceKm` at a steady
 * `paceMinPerKm`. Returns 0 for a non-positive distance or pace.
 */
export function timeForPace(
  totalDistanceKm: number,
  paceMinPerKm: number,
): number {
  if (!isPositive(totalDistanceKm) || !isPositive(paceMinPerKm)) return 0;
  return paceMinPerKm * totalDistanceKm * 60;
}

/**
 * Work a scenario out over a route: per-km paces from its strategy, the split
 * table those paces produce, and the summary numbers the comparison screen
 * shows. An unknown strategyId falls back to the even split. A non-positive
 * distance or target time yields a zeroed result with empty arrays.
 *
 * The halves are cut at exactly totalDistanceKm/2, interpolating inside the
 * kilometer that straddles halfway rather than snapping to a km boundary.
 */
export function evaluateScenario(
  scenario: PaceScenario,
  totalDistanceKm: number,
  elevations?: { gain: number; loss: number }[],
): ScenarioResult {
  if (!isPositive(totalDistanceKm) || !isPositive(scenario.targetTimeSeconds)) {
    return emptyResult(scenario);
  }

  const targetPace = paceForTargetTime(totalDistanceKm, scenario.targetTimeSeconds);
  const strategy =
    getStrategyById(scenario.strategyId) ?? getStrategyById(FALLBACK_STRATEGY_ID);
  const paces: PaceEntry[] = strategy
    ? strategy.generate(totalDistanceKm, targetPace, elevations)
    : generateDefaultPaces(totalDistanceKm, targetPace);

  const table = buildTimeTableFromPaces(paces, totalDistanceKm);
  const finishSeconds = totalTimeFromTable(table);

  const sortedPaces = [...paces].sort((a, b) => a.kmIndex - b.kmIndex);
  const splits: ScenarioSplit[] = [];
  for (let i = 1; i < table.length; i++) {
    const prev = table[i - 1];
    const curr = table[i];
    const segmentKm = (curr.distance - prev.distance) / 1000;
    const segmentSeconds = curr.cumulativeTime - prev.cumulativeTime;
    const entry = sortedPaces[i - 1];
    let paceMinPerKm = 0;
    if (entry) {
      paceMinPerKm = entry.paceMinPerKm;
    } else if (segmentKm > 0) {
      paceMinPerKm = segmentSeconds / 60 / segmentKm;
    }
    splits.push({
      kmIndex: i - 1,
      segmentKm,
      paceMinPerKm,
      segmentSeconds,
      cumulativeSeconds: curr.cumulativeTime,
    });
  }

  const firstHalfSeconds = distanceToTime((totalDistanceKm / 2) * 1000, table);
  const secondHalfSeconds = finishSeconds - firstHalfSeconds;

  let fastestKm = { kmIndex: NO_KM_INDEX, paceMinPerKm: 0 };
  let slowestKm = { kmIndex: NO_KM_INDEX, paceMinPerKm: 0 };
  for (const split of splits) {
    if (fastestKm.kmIndex === NO_KM_INDEX || split.paceMinPerKm < fastestKm.paceMinPerKm) {
      fastestKm = { kmIndex: split.kmIndex, paceMinPerKm: split.paceMinPerKm };
    }
    if (slowestKm.kmIndex === NO_KM_INDEX || split.paceMinPerKm > slowestKm.paceMinPerKm) {
      slowestKm = { kmIndex: split.kmIndex, paceMinPerKm: split.paceMinPerKm };
    }
  }

  return {
    scenario,
    paces,
    splits,
    finishSeconds,
    avgPaceMinPerKm: finishSeconds / 60 / totalDistanceKm,
    firstHalfSeconds,
    secondHalfSeconds,
    splitDifferenceSeconds: secondHalfSeconds - firstHalfSeconds,
    fastestKm,
    slowestKm,
  };
}

/**
 * Evaluate every scenario over the same route and rank them. Deltas are
 * measured against the first scenario, so `deltasVsBaseline[0]` is always 0.
 * Ties on finish time resolve to the earliest scenario in the list. An empty
 * scenario list gives empty arrays and fastest/slowest index -1.
 */
export function compareScenarios(
  scenarios: PaceScenario[],
  totalDistanceKm: number,
  elevations?: { gain: number; loss: number }[],
): ScenarioComparison {
  if (scenarios.length === 0) {
    return { results: [], deltasVsBaseline: [], fastestIndex: -1, slowestIndex: -1 };
  }

  const results = scenarios.map((scenario) =>
    evaluateScenario(scenario, totalDistanceKm, elevations),
  );
  const baselineFinish = results[0].finishSeconds;
  const deltasVsBaseline = results.map((r) => r.finishSeconds - baselineFinish);

  let fastestIndex = 0;
  let slowestIndex = 0;
  for (let i = 1; i < results.length; i++) {
    if (results[i].finishSeconds < results[fastestIndex].finishSeconds) fastestIndex = i;
    if (results[i].finishSeconds > results[slowestIndex].finishSeconds) slowestIndex = i;
  }

  return { results, deltasVsBaseline, fastestIndex, slowestIndex };
}

/**
 * One row of the pace reference band: a pace and the finish time it produces.
 */
export interface PaceBandRow {
  paceMinPerKm: number;
  paceLabel: string; // '5:20'
  finishSeconds: number;
  finishLabel: string; // '1:52:32'
}

/**
 * A table of finish times across a pace range, for a scrollable reference band.
 *
 * Rows run fast to slow and the middle row is exactly `centerPaceMinPerKm`.
 * With an even `rowCount` the middle row sits at index rowCount/2, so there is
 * one more row above the centre than below it. Rows whose pace would fall to
 * zero or below are dropped, which can make the result shorter than
 * `rowCount`. A non-positive distance, centre pace, step or row count returns
 * an empty array.
 */
export function buildPaceBand(
  totalDistanceKm: number,
  centerPaceMinPerKm: number,
  stepSeconds: number = DEFAULT_BAND_STEP_SECONDS,
  rowCount: number = DEFAULT_BAND_ROW_COUNT,
): PaceBandRow[] {
  const rows = Math.floor(rowCount);
  if (
    !isPositive(totalDistanceKm) ||
    !isPositive(centerPaceMinPerKm) ||
    !isPositive(stepSeconds) ||
    !isPositive(rows)
  ) {
    return [];
  }

  const stepMinutes = stepSeconds / 60;
  const half = Math.floor(rows / 2);
  const band: PaceBandRow[] = [];

  for (let i = 0; i < rows; i++) {
    const paceMinPerKm = centerPaceMinPerKm + (i - half) * stepMinutes;
    if (paceMinPerKm <= 0) continue;
    const finishSeconds = timeForPace(totalDistanceKm, paceMinPerKm);
    band.push({
      paceMinPerKm,
      paceLabel: formatPace(paceMinPerKm),
      finishSeconds,
      finishLabel: formatTotalTime(finishSeconds),
    });
  }

  return band;
}

/**
 * A predicted performance at one race distance.
 */
export interface EquivalentRace {
  distanceKm: number;
  label: string; // '5K', '10K', 'Half marathon', 'Marathon'
  timeSeconds: number;
  paceMinPerKm: number;
}

/** Label an arbitrary distance, trimming to at most two decimals: '12.5 km'. */
function formatDistanceLabel(distanceKm: number): string {
  return `${Number(distanceKm.toFixed(2))} km`;
}

/** Apply Riegel's formula to move a known performance to another distance. */
function riegelRow(
  targetKm: number,
  label: string,
  knownDistanceKm: number,
  knownTimeSeconds: number,
): EquivalentRace {
  const timeSeconds =
    knownTimeSeconds * Math.pow(targetKm / knownDistanceKm, RIEGEL_EXPONENT);
  return {
    distanceKm: targetKm,
    label,
    timeSeconds,
    paceMinPerKm: timeSeconds / 60 / targetKm,
  };
}

/**
 * Riegel race-time prediction across standard distances.
 *
 * Rows cover 5K, 10K, the half marathon and the marathon, plus the input
 * distance itself when it is more than 50 m away from all of them. Rows are
 * ordered by ascending distance. A non-positive distance or time returns an
 * empty array.
 */
export function predictEquivalentTimes(
  distanceKm: number,
  timeSeconds: number,
): EquivalentRace[] {
  if (!isPositive(distanceKm) || !isPositive(timeSeconds)) return [];

  const rows: EquivalentRace[] = [];
  let inputMatchesStandard = false;

  for (let i = 0; i < STANDARD_RACE_DISTANCES_KM.length; i++) {
    const standardKm = STANDARD_RACE_DISTANCES_KM[i];
    if (Math.abs(standardKm - distanceKm) <= DISTANCE_MATCH_TOLERANCE_KM) {
      inputMatchesStandard = true;
    }
    rows.push(riegelRow(standardKm, STANDARD_RACE_LABELS[i], distanceKm, timeSeconds));
  }

  if (!inputMatchesStandard) {
    rows.push(
      riegelRow(distanceKm, formatDistanceLabel(distanceKm), distanceKm, timeSeconds),
    );
  }

  rows.sort((a, b) => a.distanceKm - b.distanceKm);
  return rows;
}

/**
 * How far ahead of or behind the baseline a scenario is at each km marker.
 */
export interface SplitDelta {
  kmIndex: number;
  /** cumulative seconds ahead of (negative) or behind (positive) the baseline. */
  cumulativeDeltaSeconds: number;
}

/**
 * Cumulative time differences between two evaluated scenarios, one row per
 * kilometer the two have in common. Either result having no splits returns an
 * empty array.
 */
export function buildSplitDeltas(
  baseline: ScenarioResult,
  other: ScenarioResult,
): SplitDelta[] {
  if (baseline.splits.length === 0 || other.splits.length === 0) return [];

  const otherCumulative = new Map<number, number>();
  for (const split of other.splits) {
    otherCumulative.set(split.kmIndex, split.cumulativeSeconds);
  }

  const deltas: SplitDelta[] = [];
  for (const split of baseline.splits) {
    const cumulative = otherCumulative.get(split.kmIndex);
    if (cumulative === undefined) continue;
    deltas.push({
      kmIndex: split.kmIndex,
      cumulativeDeltaSeconds: cumulative - split.cumulativeSeconds,
    });
  }

  return deltas;
}
