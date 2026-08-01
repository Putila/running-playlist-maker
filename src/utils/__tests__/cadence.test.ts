import { describe, it, expect } from 'vitest';
import {
  REFERENCE_HEIGHT_CM,
  cadenceTargetFor,
  calibrateFromMeasurement,
  classifyBpm,
  speedMetresPerSecond,
  stepsPerMinuteFor,
} from '../cadence.ts';

describe('speedMetresPerSecond', () => {
  it('converts pace to speed', () => {
    // 6:00/km is 10 km/h is 2.778 m/s.
    expect(speedMetresPerSecond(6)).toBeCloseTo(2.7778, 4);
    expect(speedMetresPerSecond(4)).toBeCloseTo(4.1667, 4);
  });
});

describe('stepsPerMinuteFor', () => {
  /**
   * The model's contract. Every cell was worked out by hand from
   * spm = 131 + 13 * speed - 0.35 * (height - 175); if a change moves any of
   * these, the change is to the model, not to the test.
   */
  const CONTRACT: { paceMinPerKm: number; label: string; byHeight: Record<number, number> }[] = [
    { paceMinPerKm: 6.5, label: '6:30', byHeight: { 165: 168, 175: 164, 185: 161, 195: 157 } },
    { paceMinPerKm: 6.0, label: '6:00', byHeight: { 165: 171, 175: 167, 185: 164, 195: 160 } },
    { paceMinPerKm: 5.5, label: '5:30', byHeight: { 165: 174, 175: 170, 185: 167, 195: 163 } },
    { paceMinPerKm: 5.0, label: '5:00', byHeight: { 165: 178, 175: 174, 185: 171, 195: 167 } },
    { paceMinPerKm: 4.5, label: '4:30', byHeight: { 165: 183, 175: 179, 185: 176, 195: 172 } },
    { paceMinPerKm: 4.0, label: '4:00', byHeight: { 165: 189, 175: 185, 185: 182, 195: 178 } },
  ];

  for (const { paceMinPerKm, label, byHeight } of CONTRACT) {
    for (const [heightCm, expected] of Object.entries(byHeight)) {
      it(`${label}/km at ${heightCm} cm is ${expected} spm`, () => {
        expect(stepsPerMinuteFor(paceMinPerKm, Number(heightCm))).toBe(expected);
      });
    }
  }

  it('turns over faster as the pace quickens', () => {
    const slow = stepsPerMinuteFor(6.5, REFERENCE_HEIGHT_CM);
    const fast = stepsPerMinuteFor(4.0, REFERENCE_HEIGHT_CM);
    expect(fast).toBeGreaterThan(slow);
  });

  it('turns over slower as the runner gets taller', () => {
    const short = stepsPerMinuteFor(5, 160);
    const tall = stepsPerMinuteFor(5, 200);
    expect(short).toBeGreaterThan(tall);
  });

  it('clamps a very short runner at a sprint to the ceiling', () => {
    // 150 cm at 3:00/km would model out at ~212 spm.
    expect(stepsPerMinuteFor(3, 150)).toBe(200);
  });

  it('clamps a very tall runner at a jog to the floor', () => {
    // 210 cm at 7:30/km would model out at ~148 spm.
    expect(stepsPerMinuteFor(7.5, 210)).toBe(150);
  });

  it('stays inside the bounds at 150 cm and 210 cm across the pace range', () => {
    for (const heightCm of [150, 210]) {
      for (let pace = 3; pace <= 9; pace += 0.5) {
        const spm = stepsPerMinuteFor(pace, heightCm);
        expect(spm).toBeGreaterThanOrEqual(150);
        expect(spm).toBeLessThanOrEqual(200);
      }
    }
  });

  it('never returns Infinity or NaN for a zero, negative or missing pace', () => {
    for (const pace of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const spm = stepsPerMinuteFor(pace, 178);
      expect(Number.isFinite(spm)).toBe(true);
      expect(spm).toBeGreaterThanOrEqual(150);
      expect(spm).toBeLessThanOrEqual(200);
    }
  });
});

describe('cadenceTargetFor', () => {
  it('puts the 1:1 window around the step rate and the 2:1 window at half', () => {
    // The worked example from the plan: 175 cm at 5:00/km.
    const target = cadenceTargetFor(5, 175);
    expect(target.stepsPerMinute).toBe(174);
    expect(target.bpmRange).toEqual([170, 178]);
    expect(target.halfTimeBpmRange).toEqual([85, 89]);
  });

  it('rounds the half-time centre rather than leaving a fraction', () => {
    const target = cadenceTargetFor(5.5, 175); // 170 spm
    expect(target.stepsPerMinute).toBe(170);
    expect(target.halfTimeBpmRange).toEqual([83, 87]);

    const odd = cadenceTargetFor(6.5, 165); // 168 spm -> 84
    expect(odd.halfTimeBpmRange).toEqual([82, 86]);
  });
});

describe('classifyBpm', () => {
  const target = cadenceTargetFor(5, 175); // 174 spm, [170,178] and [85,89]

  it('accepts both edges of the 1:1 window', () => {
    expect(classifyBpm(170, target)).toEqual({ inSync: true, ratio: '1:1', deltaBpm: 0 });
    expect(classifyBpm(178, target)).toEqual({ inSync: true, ratio: '1:1', deltaBpm: 0 });
  });

  it('accepts both edges of the half-time window', () => {
    expect(classifyBpm(85, target)).toEqual({ inSync: true, ratio: '2:1', deltaBpm: 0 });
    expect(classifyBpm(89, target)).toEqual({ inSync: true, ratio: '2:1', deltaBpm: 0 });
  });

  it('rejects one BPM outside either window and reports the signed miss', () => {
    expect(classifyBpm(169, target)).toEqual({ inSync: false, ratio: null, deltaBpm: -1 });
    expect(classifyBpm(179, target)).toEqual({ inSync: false, ratio: null, deltaBpm: 1 });
    expect(classifyBpm(84, target)).toEqual({ inSync: false, ratio: null, deltaBpm: -1 });
    expect(classifyBpm(90, target)).toEqual({ inSync: false, ratio: null, deltaBpm: 1 });
  });

  it('measures a miss against whichever window is closer', () => {
    // 128 is 42 below the 1:1 window but only 39 above the half-time one.
    expect(classifyBpm(128, target).deltaBpm).toBe(39);
    // 120 is 50 below 1:1 and 31 above half time.
    expect(classifyBpm(120, target).deltaBpm).toBe(31);
    // 160 is 10 below 1:1 and 71 above half time.
    expect(classifyBpm(160, target).deltaBpm).toBe(-10);
  });

  it('treats a missing BPM as unknown rather than as a mismatch', () => {
    for (const bpm of [0, -1, Number.NaN]) {
      expect(classifyBpm(bpm, target)).toEqual({
        inSync: false,
        ratio: null,
        deltaBpm: 0,
      });
    }
  });
});

describe('calibrateFromMeasurement', () => {
  it('re-fits the intercept so the measurement is reproduced exactly', () => {
    const { baseSpm } = calibrateFromMeasurement(176, 5.5);
    const speed = speedMetresPerSecond(5.5);
    expect(baseSpm + 13 * speed).toBeCloseTo(176, 6);
  });

  it('falls back to the default intercept on an unusable pace', () => {
    expect(calibrateFromMeasurement(176, 0).baseSpm).toBe(131);
    expect(calibrateFromMeasurement(176, -3).baseSpm).toBe(131);
    expect(calibrateFromMeasurement(Number.NaN, 5.5).baseSpm).toBe(131);
  });
});

describe('a calibrated model', () => {
  const calibration = { measuredStepsPerMinute: 176, atPaceMinPerKm: 5.5 };

  it('returns the measured value at the pace it was measured at', () => {
    expect(stepsPerMinuteFor(5.5, 178, calibration)).toBe(176);
  });

  it('ignores height once a measurement exists', () => {
    expect(stepsPerMinuteFor(5, 160, calibration)).toBe(
      stepsPerMinuteFor(5, 200, calibration),
    );
  });

  it('still scales with pace', () => {
    expect(stepsPerMinuteFor(4.5, 178, calibration)).toBeGreaterThan(
      stepsPerMinuteFor(6, 178, calibration),
    );
  });

  it('beats the uncalibrated estimate for a runner who turns over quickly', () => {
    // A 178 cm runner modelled at 5:30 would be 169; this one measures 176.
    expect(stepsPerMinuteFor(5.5, 178)).toBe(169);
    expect(stepsPerMinuteFor(5.5, 178, calibration)).toBe(176);
  });

  it('is still clamped', () => {
    const extreme = { measuredStepsPerMinute: 230, atPaceMinPerKm: 5.5 };
    expect(stepsPerMinuteFor(4, 178, extreme)).toBe(200);
  });
});
