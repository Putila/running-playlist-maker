/**
 * Running cadence, and the music tempo that matches it.
 *
 * Every identifier here says `stepsPerMinute`, never `cadence`, on purpose.
 * Music has to be matched against **step** frequency — every footfall, both
 * legs, typically 150-190/min. *Stride* frequency counts one leg and is half
 * that, and getting the factor of two backwards would make the whole feature
 * wrong in a way that still looks plausible.
 *
 * The model is a linear fit through recreational-runner anchor values (~167 spm
 * at 6:00/km, ~174 at 5:00/km, ~185 at 4:00/km) with a height correction. It is
 * an estimate: the height coefficient in particular is a rule of thumb, not a
 * published regression. A reading off a running watch beats it outright, which
 * is what calibrateFromMeasurement is for.
 */

/** Height the speed fit is calibrated at. */
export const REFERENCE_HEIGHT_CM = 175;

/** Intercept of the speed fit, in steps per minute. */
const BASE_SPM = 131;

/** Steps per minute gained per m/s of speed. */
const SPM_PER_MS = 13;

/** Steps per minute lost per cm of height above the reference. */
const SPM_PER_CM = 0.35;

/** Bounds on the result, so an extreme height or pace cannot produce nonsense. */
const MIN_SPM = 150;
const MAX_SPM = 200;

/** Half-width of the 1:1 window — one beat per footfall. */
const ONE_TO_ONE_TOLERANCE_BPM = 4;

/** Half-width of the 2:1 window — one beat per two footfalls. */
const HALF_TIME_TOLERANCE_BPM = 2;

export interface CadenceTarget {
  stepsPerMinute: number;
  /** 1:1 window — one beat per footfall. */
  bpmRange: [number, number];
  /** 2:1 window — one beat per two footfalls, where most music sits. */
  halfTimeBpmRange: [number, number];
}

/**
 * A watch reading and the pace it was taken at.
 *
 * The pace is not optional: a long run at 6:20/km and a tempo run at 4:40/km
 * produce very different cadences, so a bare number would be unusable.
 */
export interface CadenceCalibration {
  measuredStepsPerMinute: number;
  atPaceMinPerKm: number;
}

export interface BpmMatch {
  inSync: boolean;
  /** Which ratio the track satisfies, or null when it satisfies neither. */
  ratio: '1:1' | '2:1' | null;
  /**
   * Signed BPM distance to the nearest acceptable window, 0 when in sync.
   * Negative means the track is slower than the window it is closest to.
   */
  deltaBpm: number;
}

/** Pace in minutes per kilometre to speed in metres per second. */
export function speedMetresPerSecond(paceMinPerKm: number): number {
  return 1000 / (paceMinPerKm * 60);
}

/**
 * Clamp to the plausible range and round to a whole step per minute.
 *
 * This is also the guard against garbage input: a pace of 0 gives an infinite
 * speed, and a negative pace a negative one, both of which land on a bound
 * rather than escaping into the UI. NaN has no meaningful side to fall off, so
 * it takes the floor.
 */
function clampStepsPerMinute(value: number): number {
  if (Number.isNaN(value)) return MIN_SPM;
  return Math.round(Math.min(MAX_SPM, Math.max(MIN_SPM, value)));
}

/**
 * Re-fit the intercept from a measured cadence.
 *
 * The height correction is dropped entirely rather than layered on top: a real
 * reading already contains whatever that correction was trying to approximate,
 * plus everything it cannot know about this runner's gait.
 */
export function calibrateFromMeasurement(
  measuredStepsPerMinute: number,
  atPaceMinPerKm: number,
): { baseSpm: number } {
  const speed = speedMetresPerSecond(atPaceMinPerKm);
  if (!Number.isFinite(speed) || speed <= 0 || !Number.isFinite(measuredStepsPerMinute)) {
    return { baseSpm: BASE_SPM };
  }
  return { baseSpm: measuredStepsPerMinute - SPM_PER_MS * speed };
}

/**
 * Target step rate for a pace, in steps per minute.
 *
 * With a calibration the height is ignored, because the measurement supersedes
 * the estimate it was standing in for.
 */
export function stepsPerMinuteFor(
  paceMinPerKm: number,
  heightCm: number,
  calibration?: CadenceCalibration | null,
): number {
  const speed = speedMetresPerSecond(paceMinPerKm);

  if (calibration) {
    const { baseSpm } = calibrateFromMeasurement(
      calibration.measuredStepsPerMinute,
      calibration.atPaceMinPerKm,
    );
    return clampStepsPerMinute(baseSpm + SPM_PER_MS * speed);
  }

  const heightCorrection = SPM_PER_CM * (heightCm - REFERENCE_HEIGHT_CM);
  return clampStepsPerMinute(BASE_SPM + SPM_PER_MS * speed - heightCorrection);
}

/**
 * Step rate for a pace plus the two BPM windows worth offering.
 *
 * Only 1:1 and 2:1 are offered. 3:2 and friends are arithmetically valid and
 * feel wrong to run to, so listing them would be false precision.
 */
export function cadenceTargetFor(
  paceMinPerKm: number,
  heightCm: number,
  calibration?: CadenceCalibration | null,
): CadenceTarget {
  const stepsPerMinute = stepsPerMinuteFor(paceMinPerKm, heightCm, calibration);
  const halfTime = Math.round(stepsPerMinute / 2);

  return {
    stepsPerMinute,
    bpmRange: [
      stepsPerMinute - ONE_TO_ONE_TOLERANCE_BPM,
      stepsPerMinute + ONE_TO_ONE_TOLERANCE_BPM,
    ],
    halfTimeBpmRange: [
      halfTime - HALF_TIME_TOLERANCE_BPM,
      halfTime + HALF_TIME_TOLERANCE_BPM,
    ],
  };
}

function isWithin(value: number, [low, high]: [number, number]): boolean {
  return value >= low && value <= high;
}

/** Signed distance from a value to the nearest edge of a range. */
function distanceToRange(value: number, [low, high]: [number, number]): number {
  if (value < low) return value - low;
  if (value > high) return value - high;
  return 0;
}

/**
 * Whether a track's tempo fits the target, and by how much it misses.
 *
 * A miss is reported against whichever window is closer, so a 128 BPM track
 * against a 174 spm target reads as 39 BPM fast for a half-time match rather
 * than 42 slow for a 1:1 one.
 */
export function classifyBpm(bpm: number, target: CadenceTarget): BpmMatch {
  if (!Number.isFinite(bpm) || bpm <= 0) {
    return { inSync: false, ratio: null, deltaBpm: 0 };
  }

  if (isWithin(bpm, target.bpmRange)) {
    return { inSync: true, ratio: '1:1', deltaBpm: 0 };
  }
  if (isWithin(bpm, target.halfTimeBpmRange)) {
    return { inSync: true, ratio: '2:1', deltaBpm: 0 };
  }

  const toOneToOne = distanceToRange(bpm, target.bpmRange);
  const toHalfTime = distanceToRange(bpm, target.halfTimeBpmRange);
  const nearest =
    Math.abs(toHalfTime) < Math.abs(toOneToOne) ? toHalfTime : toOneToOne;

  return { inSync: false, ratio: null, deltaBpm: nearest };
}
