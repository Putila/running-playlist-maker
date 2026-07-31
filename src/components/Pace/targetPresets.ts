import { paceForTargetTime, timeForPace } from '../../utils/paceCompare.ts';

/**
 * Finish-time presets for the target stepper, plus the clamp the store applies.
 *
 * The store already clamps `setTargetTimeSeconds`, but the screen needs the same
 * bounds to grey out a stepper button before it stops responding — a control
 * that visibly does nothing is worse than one that is obviously unavailable.
 */

/** 10 minutes. Matches the clamp in RaceStore.setTargetTimeSeconds. */
export const TARGET_MIN_SECONDS = 600;

/** 10 hours. Matches the clamp in RaceStore.setTargetTimeSeconds. */
export const TARGET_MAX_SECONDS = 36000;

/** Seconds moved by one tap of the target stepper. */
export const TARGET_STEP_SECONDS = 15;

/** Half-marathon distances, in km, that get the half-marathon preset ladder. */
const HALF_RANGE_KM = { min: 19, max: 23 };

/** Marathon distances, in km, that get the marathon preset ladder. */
const MARATHON_RANGE_KM = { min: 40, max: 44 };

/** 1:30 through 2:30 — the spread a half-marathon field actually finishes in. */
const HALF_PRESETS = [5400, 6000, 6300, 6600, 7200, 7800, 8100, 9000];

/** 3:00 through 5:00. */
const MARATHON_PRESETS = [10800, 11700, 12600, 13500, 14400, 16200, 18000];

/**
 * Pace offsets, in seconds per km, used to derive presets for a distance with no
 * canonical ladder — a 10K, or a training loop of some arbitrary length.
 */
const DERIVED_PACE_OFFSETS_SECONDS = [-45, -30, -15, 0, 15, 30, 45];

/** Quarter of a minute: the pace grid derived presets are anchored to. */
const PACE_ANCHOR_STEP_MIN = 0.25;

export function clampTargetSeconds(seconds: number): number {
  return Math.max(
    TARGET_MIN_SECONDS,
    Math.min(TARGET_MAX_SECONDS, Math.round(seconds)),
  );
}

/**
 * Derive a preset ladder from the current target by stepping the average pace.
 *
 * The ladder is anchored to a round 15 s/km rather than to the exact current
 * pace, so nudging the target by 15 s does not relabel every chip under the
 * runner's thumb.
 */
function derivePresets(distanceKm: number, targetTimeSeconds: number): number[] {
  const pace = paceForTargetTime(distanceKm, targetTimeSeconds);
  if (pace <= 0) return [];

  const anchorPace =
    Math.round(pace / PACE_ANCHOR_STEP_MIN) * PACE_ANCHOR_STEP_MIN;
  const seen = new Set<number>();

  for (const offsetSeconds of DERIVED_PACE_OFFSETS_SECONDS) {
    const candidatePace = anchorPace + offsetSeconds / 60;
    if (candidatePace <= 0) continue;
    const rawFinish = timeForPace(distanceKm, candidatePace);
    if (rawFinish <= 0) continue;
    // Snap to the stepper's own 15 s grid so a chip is always reachable by hand.
    const finish = clampTargetSeconds(
      Math.round(rawFinish / TARGET_STEP_SECONDS) * TARGET_STEP_SECONDS,
    );
    seen.add(finish);
  }

  return [...seen].sort((a, b) => a - b);
}

/**
 * Finish-time presets appropriate to the distance being planned: the standard
 * ladders for a half and a full marathon, and a pace-derived ladder otherwise.
 */
export function buildTargetPresets(
  distanceKm: number,
  targetTimeSeconds: number,
): number[] {
  if (distanceKm >= HALF_RANGE_KM.min && distanceKm <= HALF_RANGE_KM.max) {
    return HALF_PRESETS;
  }
  if (
    distanceKm >= MARATHON_RANGE_KM.min &&
    distanceKm <= MARATHON_RANGE_KM.max
  ) {
    return MARATHON_PRESETS;
  }
  return derivePresets(distanceKm, targetTimeSeconds);
}
