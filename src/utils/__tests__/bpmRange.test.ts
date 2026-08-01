import { describe, it, expect } from 'vitest';
import {
  clampBpm,
  describeRange,
  matchedMultiple,
  matchesBpmRange,
  rangeFromCadence,
} from '../bpmRange.ts';
import { cadenceTargetFor } from '../cadence.ts';

const RANGE = { minBpm: 167, maxBpm: 175, allowHalfDouble: false };
const LENIENT = { ...RANGE, allowHalfDouble: true };

describe('matchedMultiple', () => {
  it('matches a tempo inside the range at 1x', () => {
    expect(matchedMultiple(171, RANGE)).toBe(1);
    expect(matchedMultiple(167, RANGE)).toBe(1);
    expect(matchedMultiple(175, RANGE)).toBe(1);
  });

  it('rejects just outside the range', () => {
    expect(matchedMultiple(166, RANGE)).toBeNull();
    expect(matchedMultiple(176, RANGE)).toBeNull();
  });

  it('accepts half-time music only when asked to', () => {
    // 86 x 2 = 172, inside 167-175. This is the case that matters: most music
    // is written here rather than above 167.
    expect(matchedMultiple(86, RANGE)).toBeNull();
    expect(matchedMultiple(86, LENIENT)).toBe(2);
  });

  it('accepts double-time music', () => {
    // 340 / 2 = 170.
    expect(matchedMultiple(340, LENIENT)).toBe(0.5);
  });

  it('prefers the literal match over a multiple', () => {
    // 170 is in range outright; 170 x 2 and 170 / 2 are not, but the point is
    // that a direct hit is never reported as a doubling.
    expect(matchedMultiple(170, LENIENT)).toBe(1);
  });

  it('prefers doubling over halving when both would fit', () => {
    // A range wide enough to contain both 2x and 0.5x of 100: 50 to 200.
    const wide = { minBpm: 50, maxBpm: 200, allowHalfDouble: true };
    expect(matchedMultiple(100, wide)).toBe(1);
    // 30 doubles to 60 (in range) and halves to 15 (out).
    expect(matchedMultiple(30, wide)).toBe(2);
    // 420 doubles to 840 (out) and halves to 210 (out) -> no match.
    expect(matchedMultiple(420, wide)).toBeNull();
  });

  it('tolerates a reversed range', () => {
    expect(matchedMultiple(171, { minBpm: 175, maxBpm: 167, allowHalfDouble: false })).toBe(1);
  });

  it('treats a missing tempo as no match rather than as zero', () => {
    for (const bpm of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(matchedMultiple(bpm, LENIENT)).toBeNull();
      expect(matchesBpmRange(bpm, LENIENT)).toBe(false);
    }
  });
});

describe('rangeFromCadence', () => {
  it('takes the one-beat-per-step window and allows half time', () => {
    // 178 cm at 5:15/km is 171 spm.
    const range = rangeFromCadence(cadenceTargetFor(5.25, 178));
    expect(range).toEqual({ minBpm: 167, maxBpm: 175, allowHalfDouble: true });
  });

  it('produces a range that accepts the target cadence itself', () => {
    const target = cadenceTargetFor(5, 175); // 174 spm
    const range = rangeFromCadence(target);
    expect(matchesBpmRange(target.stepsPerMinute, range)).toBe(true);
    // And the half-time centre, via the doubling rule.
    expect(matchesBpmRange(target.stepsPerMinute / 2, range)).toBe(true);
  });
});

describe('clampBpm', () => {
  it('holds bounds inside something runnable', () => {
    expect(clampBpm(10)).toBe(40);
    expect(clampBpm(500)).toBe(240);
    expect(clampBpm(171.4)).toBe(171);
  });

  it('does not pass NaN through', () => {
    expect(clampBpm(Number.NaN)).toBe(40);
  });
});

describe('describeRange', () => {
  it('reads low to high whichever way round it is stored', () => {
    expect(describeRange(RANGE)).toBe('167–175 BPM');
    expect(describeRange({ minBpm: 175, maxBpm: 167, allowHalfDouble: false })).toBe(
      '167–175 BPM',
    );
  });
});
