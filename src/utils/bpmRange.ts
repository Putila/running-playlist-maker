import type { CadenceTarget } from './cadence.ts';

/**
 * A tempo window to filter a playlist by.
 *
 * `allowHalfDouble` is what makes this usable rather than pedantic: an 87 BPM
 * track is a perfectly good match for a 174 spm cadence — one beat every two
 * steps — and most music sits at that half-time tempo rather than at 170-plus.
 * Filtering on the literal range alone would throw away most of the good
 * candidates.
 */
export interface BpmRange {
  minBpm: number;
  maxBpm: number;
  allowHalfDouble: boolean;
}

/** Widest range the UI will accept, either side of anything runnable. */
export const MIN_ALLOWED_BPM = 40;
export const MAX_ALLOWED_BPM = 240;

/** Which multiple of a track's tempo lands inside the range, if any. */
export type BpmMultiple = 1 | 2 | 0.5;

export function matchedMultiple(
  bpm: number,
  range: BpmRange,
): BpmMultiple | null {
  if (!Number.isFinite(bpm) || bpm <= 0) return null;

  const low = Math.min(range.minBpm, range.maxBpm);
  const high = Math.max(range.minBpm, range.maxBpm);
  const within = (value: number) => value >= low && value <= high;

  if (within(bpm)) return 1;
  if (!range.allowHalfDouble) return null;
  // Doubling first: a slow-reported tempo matching a fast target is the common
  // case, since most music is written at half a runner's step rate.
  if (within(bpm * 2)) return 2;
  if (within(bpm / 2)) return 0.5;
  return null;
}

export function matchesBpmRange(bpm: number, range: BpmRange): boolean {
  return matchedMultiple(bpm, range) !== null;
}

/**
 * The one-beat-per-step window for a cadence target, which is the range a
 * runner actually wants and so the sensible default for the mixer.
 */
export function rangeFromCadence(target: CadenceTarget): BpmRange {
  return {
    minBpm: target.bpmRange[0],
    maxBpm: target.bpmRange[1],
    allowHalfDouble: true,
  };
}

/** Clamp a hand-typed bound into something the filter can use. */
export function clampBpm(value: number): number {
  if (!Number.isFinite(value)) return MIN_ALLOWED_BPM;
  return Math.min(MAX_ALLOWED_BPM, Math.max(MIN_ALLOWED_BPM, Math.round(value)));
}

/** 'Race mix 167-175 BPM' — the default name for a generated playlist. */
export function describeRange(range: BpmRange): string {
  const low = Math.min(range.minBpm, range.maxBpm);
  const high = Math.max(range.minBpm, range.maxBpm);
  return `${low}–${high} BPM`;
}
