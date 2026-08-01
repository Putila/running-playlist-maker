import { describe, it, expect } from 'vitest';
import {
  estimateSweatRate,
  sweatRateFromTest,
  buildCarbLoadPlan,
  buildHydrationPlan,
  buildInRaceFuelTargets,
  buildFuelingPlan,
  HYPONATRAEMIA_WARNING_ID,
} from '../fueling.ts';
import type {
  AthleteProfile,
  FoodPortion,
  FuelMessage,
  FuelingPlanInput,
  RaceConditions,
} from '../fueling.ts';
import enFuel from '../../i18n/locales/en/fuel.json';
import fiFuel from '../../i18n/locales/fi/fuel.json';

const RACE_DATE = '2026-08-22'; // Helsinki Half Marathon 2026, a Saturday
const NEUTRAL: RaceConditions = { temperatureC: 20, humidityPct: 60 };
const PROFILE_70: AthleteProfile = { weightKg: 70 };

function totalCarbs(foods: FoodPortion[]): number {
  return foods.reduce((sum, food) => sum + food.carbGrams, 0);
}

/**
 * The plan builders return message identifiers rather than sentences, so the
 * assertions below name the advice that has to be there and, where the number
 * carries the meaning, the values it interpolates. Rewording a warning is then a
 * translation change rather than a test failure.
 */
function ids(messages: FuelMessage[]): string[] {
  return messages.map((message) => message.id);
}

function valuesOf(messages: FuelMessage[], id: string): Record<string, unknown> | undefined {
  return messages.find((message) => message.id === id)?.values;
}

function planInput(overrides: Partial<FuelingPlanInput> = {}): FuelingPlanInput {
  return {
    profile: PROFILE_70,
    conditions: NEUTRAL,
    raceDurationSeconds: 6300,
    avgPaceMinPerKm: 5,
    raceDateIso: RACE_DATE,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// estimateSweatRate
// ---------------------------------------------------------------------------

describe('estimateSweatRate', () => {
  it('lands in the expected 1.1-1.3 L/h band for a 70 kg runner at 5:00/km in 20C/60% RH', () => {
    const rate = estimateSweatRate(PROFILE_70, NEUTRAL, 5);
    expect(rate).toBe(1.23);
    expect(rate).toBeGreaterThanOrEqual(1.1);
    expect(rate).toBeLessThanOrEqual(1.3);
  });

  it('matches the documented heat-balance arithmetic step by step', () => {
    // 60 / 5 = 12 km/h; 1.036 * 70 * 12 = 870.24 kcal/h; * 0.78 = 678.79 kcal/h;
    // / 580 = 1.1703 L/h; * 1.00 (20 C) * 1.05 (60% RH) = 1.2288 -> 1.23
    const speedKmh = 60 / 5;
    const heatKcalPerH = 0.78 * 1.036 * 70 * speedKmh;
    const expected = (heatKcalPerH / 580) * 1.0 * 1.05;
    expect(estimateSweatRate(PROFILE_70, NEUTRAL, 5)).toBe(Math.round(expected * 100) / 100);
  });

  it('sweats less in cold dry air', () => {
    // env 0.70 at 5 C, humidity 0.95 at 30% RH
    expect(estimateSweatRate(PROFILE_70, { temperatureC: 5, humidityPct: 30 }, 5)).toBe(0.78);
  });

  it('sweats more in hot humid air', () => {
    // env 1.25 at 30 C, humidity 1.1167 at 80% RH
    expect(estimateSweatRate(PROFILE_70, { temperatureC: 30, humidityPct: 80 }, 5)).toBe(1.63);
  });

  it('interpolates linearly between temperature anchors', () => {
    // 22.5 C sits halfway between the 1.00 and 1.12 anchors, so 1.06
    const midpoint = estimateSweatRate(PROFILE_70, { temperatureC: 22.5, humidityPct: 60 }, 5);
    const at20 = estimateSweatRate(PROFILE_70, { temperatureC: 20, humidityPct: 60 }, 5);
    const at25 = estimateSweatRate(PROFILE_70, { temperatureC: 25, humidityPct: 60 }, 5);
    expect(midpoint).toBe(1.3);
    expect(midpoint).toBeGreaterThan(at20);
    expect(midpoint).toBeLessThan(at25);
  });

  it('clamps the temperature factor below the coldest and above the hottest anchor', () => {
    expect(estimateSweatRate(PROFILE_70, { temperatureC: -10, humidityPct: 60 }, 5)).toBe(
      estimateSweatRate(PROFILE_70, { temperatureC: 5, humidityPct: 60 }, 5),
    );
    expect(estimateSweatRate(PROFILE_70, { temperatureC: 45, humidityPct: 60 }, 5)).toBe(
      estimateSweatRate(PROFILE_70, { temperatureC: 35, humidityPct: 60 }, 5),
    );
  });

  it('clamps the humidity factor outside 30-90% RH', () => {
    expect(estimateSweatRate(PROFILE_70, { temperatureC: 20, humidityPct: 0 }, 5)).toBe(
      estimateSweatRate(PROFILE_70, { temperatureC: 20, humidityPct: 30 }, 5),
    );
    expect(estimateSweatRate(PROFILE_70, { temperatureC: 20, humidityPct: 100 }, 5)).toBe(
      estimateSweatRate(PROFILE_70, { temperatureC: 20, humidityPct: 90 }, 5),
    );
  });

  it('defaults humidity to 60% when it is not given', () => {
    expect(estimateSweatRate(PROFILE_70, { temperatureC: 20 }, 5)).toBe(
      estimateSweatRate(PROFILE_70, { temperatureC: 20, humidityPct: 60 }, 5),
    );
  });

  it('rises monotonically with temperature and with humidity', () => {
    const temps = [5, 10, 15, 20, 25, 30, 35].map((temperatureC) =>
      estimateSweatRate(PROFILE_70, { temperatureC, humidityPct: 60 }, 5),
    );
    for (let i = 1; i < temps.length; i++) {
      expect(temps[i]).toBeGreaterThan(temps[i - 1]);
    }

    const humid = [30, 50, 70, 90].map((humidityPct) =>
      estimateSweatRate(PROFILE_70, { temperatureC: 20, humidityPct }, 5),
    );
    for (let i = 1; i < humid.length; i++) {
      expect(humid[i]).toBeGreaterThan(humid[i - 1]);
    }
  });

  it('clamps to the 0.4 L/h floor for a small slow runner in the cold', () => {
    expect(estimateSweatRate({ weightKg: 40 }, { temperatureC: 5, humidityPct: 30 }, 12)).toBe(0.4);
  });

  it('clamps to the 2.5 L/h ceiling for a big fast runner in the heat', () => {
    expect(estimateSweatRate({ weightKg: 110 }, { temperatureC: 35, humidityPct: 90 }, 3)).toBe(2.5);
  });

  it('clamps a zero or negative pace to the ceiling instead of returning Infinity', () => {
    expect(estimateSweatRate(PROFILE_70, NEUTRAL, 0)).toBe(2.5);
    expect(estimateSweatRate(PROFILE_70, NEUTRAL, -5)).toBe(2.5);
    expect(estimateSweatRate(PROFILE_70, NEUTRAL, Number.NaN)).toBe(2.5);
  });

  it('falls back to 70 kg when body mass is missing or nonsensical', () => {
    const reference = estimateSweatRate(PROFILE_70, NEUTRAL, 5);
    expect(estimateSweatRate({ weightKg: 0 }, NEUTRAL, 5)).toBe(reference);
    expect(estimateSweatRate({ weightKg: -10 }, NEUTRAL, 5)).toBe(reference);
    expect(estimateSweatRate({ weightKg: Number.NaN }, NEUTRAL, 5)).toBe(reference);
  });

  it('treats a non-finite temperature as neutral (the 20 C anchor)', () => {
    expect(estimateSweatRate(PROFILE_70, { temperatureC: Number.NaN, humidityPct: 60 }, 5)).toBe(
      estimateSweatRate(PROFILE_70, { temperatureC: 20, humidityPct: 60 }, 5),
    );
  });

  it('rounds to 2 decimals', () => {
    const rate = estimateSweatRate(PROFILE_70, { temperatureC: 17, humidityPct: 43 }, 4.4);
    expect(rate).toBe(Math.round(rate * 100) / 100);
  });
});

// ---------------------------------------------------------------------------
// sweatRateFromTest
// ---------------------------------------------------------------------------

describe('sweatRateFromTest', () => {
  it('adds fluid drunk to body-mass loss', () => {
    // 1.5 kg lost + 0.75 L drunk = 2.25 L in 1 h
    expect(
      sweatRateFromTest({
        weightBeforeKg: 70,
        weightAfterKg: 68.5,
        fluidDrunkMl: 750,
        durationMinutes: 60,
      }),
    ).toBe(2.25);
  });

  it('subtracts urine passed during the test', () => {
    expect(
      sweatRateFromTest({
        weightBeforeKg: 70,
        weightAfterKg: 68.5,
        fluidDrunkMl: 750,
        urineMl: 300,
        durationMinutes: 60,
      }),
    ).toBe(1.95);
  });

  it('scales by test duration', () => {
    // 2.25 L over 90 min = 1.5 L/h
    expect(
      sweatRateFromTest({
        weightBeforeKg: 70,
        weightAfterKg: 68.5,
        fluidDrunkMl: 750,
        durationMinutes: 90,
      }),
    ).toBe(1.5);
    // 1.2 L over 45 min = 1.6 L/h
    expect(
      sweatRateFromTest({
        weightBeforeKg: 70,
        weightAfterKg: 69.3,
        fluidDrunkMl: 500,
        durationMinutes: 45,
      }),
    ).toBe(1.6);
  });

  it('clamps a net fluid gain to zero', () => {
    expect(
      sweatRateFromTest({
        weightBeforeKg: 70,
        weightAfterKg: 70.5,
        fluidDrunkMl: 200,
        durationMinutes: 60,
      }),
    ).toBe(0);
  });

  it('returns 0 for a zero-length or negative test', () => {
    const base = { weightBeforeKg: 70, weightAfterKg: 69, fluidDrunkMl: 500 };
    expect(sweatRateFromTest({ ...base, durationMinutes: 0 })).toBe(0);
    expect(sweatRateFromTest({ ...base, durationMinutes: -30 })).toBe(0);
    expect(sweatRateFromTest({ ...base, durationMinutes: Number.NaN })).toBe(0);
  });

  it('returns 0 when the mass numbers are not usable', () => {
    expect(
      sweatRateFromTest({
        weightBeforeKg: Number.NaN,
        weightAfterKg: 69,
        fluidDrunkMl: 500,
        durationMinutes: 60,
      }),
    ).toBe(0);
  });

  it('treats a missing urine volume as zero', () => {
    const withUrine = sweatRateFromTest({
      weightBeforeKg: 72,
      weightAfterKg: 70.8,
      fluidDrunkMl: 600,
      urineMl: 0,
      durationMinutes: 75,
    });
    const withoutUrine = sweatRateFromTest({
      weightBeforeKg: 72,
      weightAfterKg: 70.8,
      fluidDrunkMl: 600,
      durationMinutes: 75,
    });
    expect(withoutUrine).toBe(withUrine);
    // (1.2 + 0.6) / 1.25 = 1.44
    expect(withoutUrine).toBe(1.44);
  });

  it('rounds to 2 decimals', () => {
    // (1.0 + 0.333) / (50/60) = 1.5996 -> 1.6
    expect(
      sweatRateFromTest({
        weightBeforeKg: 70,
        weightAfterKg: 69,
        fluidDrunkMl: 333,
        durationMinutes: 50,
      }),
    ).toBe(1.6);
  });
});

// ---------------------------------------------------------------------------
// buildCarbLoadPlan
// ---------------------------------------------------------------------------

describe('buildCarbLoadPlan intensity thresholds', () => {
  it('does not load for a race under 90 min', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 80 * 60, RACE_DATE);
    expect(plan.intensity).toBe('none');
    expect(plan.days).toHaveLength(1);
    expect(plan.days[0].carbGramsPerKg).toBe(7); // top of the normal 5-7 g/kg range
    expect(plan.days[0].carbGrams).toBe(490);
    expect(plan.expectedWeightGainKg).toEqual([0, 0.5]);
    expect(plan.guidance[0].id).toBe('fuel.carbLoad.guidance.noProtocol');
    expect(ids(plan.guidance)).not.toContain('fuel.carbLoad.guidance.scaleGain');
    expect(ids(plan.days[0].notes)).not.toContain(
      'fuel.carbLoad.notes.expectedScaleGain',
    );
  });

  it('loads moderately for a 90 min to 3 h race', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 6300, RACE_DATE); // 1:45 half
    expect(plan.intensity).toBe('moderate');
    expect(plan.days).toHaveLength(2);
    expect(plan.days.map((day) => day.carbGramsPerKg)).toEqual([7, 10]);
    expect(plan.days.map((day) => day.carbGrams)).toEqual([490, 700]);
    expect(plan.expectedWeightGainKg).toEqual([0.5, 1.5]);
  });

  it('loads fully for a race over 3 h', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 3.5 * 3600, RACE_DATE);
    expect(plan.intensity).toBe('full');
    expect(plan.days).toHaveLength(2);
    expect(plan.days.map((day) => day.carbGramsPerKg)).toEqual([10, 12]);
    expect(plan.days.map((day) => day.carbGrams)).toEqual([700, 840]);
    expect(plan.expectedWeightGainKg).toEqual([1, 2]);
  });

  it('switches intensity exactly at 90 min and just above 3 h', () => {
    expect(buildCarbLoadPlan(PROFILE_70, 5399, RACE_DATE).intensity).toBe('none');
    expect(buildCarbLoadPlan(PROFILE_70, 5400, RACE_DATE).intensity).toBe('moderate');
    expect(buildCarbLoadPlan(PROFILE_70, 10800, RACE_DATE).intensity).toBe('moderate');
    expect(buildCarbLoadPlan(PROFILE_70, 10801, RACE_DATE).intensity).toBe('full');
  });

  it('treats a zero or negative duration as a short race', () => {
    expect(buildCarbLoadPlan(PROFILE_70, 0, RACE_DATE).intensity).toBe('none');
    expect(buildCarbLoadPlan(PROFILE_70, -100, RACE_DATE).intensity).toBe('none');
    expect(buildCarbLoadPlan(PROFILE_70, Number.NaN, RACE_DATE).intensity).toBe('none');
  });

  it('ramps so the day before the race is the biggest day', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 3.5 * 3600, RACE_DATE);
    const dayBefore = plan.days[plan.days.length - 1];
    expect(dayBefore.daysBefore).toBe(1);
    for (const day of plan.days) {
      expect(day.carbGrams).toBeLessThanOrEqual(dayBefore.carbGrams);
    }
    expect(plan.days.map((day) => day.daysBefore)).toEqual([2, 1]);
  });
});

describe('buildCarbLoadPlan dates', () => {
  it('counts back from the race date as a local date', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 6300, RACE_DATE);
    expect(plan.days.map((day) => day.dateIso)).toEqual(['2026-08-20', '2026-08-21']);
    expect(plan.days.map((day) => day.daysBefore)).toEqual([2, 1]);
  });

  it('crosses a month boundary', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 6300, '2026-09-01');
    expect(plan.days.map((day) => day.dateIso)).toEqual(['2026-08-30', '2026-08-31']);
  });

  it('crosses a year boundary', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 6300, '2027-01-01');
    expect(plan.days.map((day) => day.dateIso)).toEqual(['2026-12-30', '2026-12-31']);
  });

  it('handles a leap day', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 6300, '2028-03-01');
    expect(plan.days.map((day) => day.dateIso)).toEqual(['2028-02-28', '2028-02-29']);
  });

  it('degrades gracefully on an unusable race date', () => {
    // The view titles a day from dateIso plus daysBefore, so an unparseable race
    // date has to leave the day count intact and the date empty.
    for (const bad of ['', 'not-a-date', '2026-08', '2026-13-01']) {
      const plan = buildCarbLoadPlan(PROFILE_70, 6300, bad);
      expect(plan.days.map((day) => day.dateIso)).toEqual(['', '']);
      expect(plan.days.map((day) => day.daysBefore)).toEqual([2, 1]);
    }
  });
});

describe('buildCarbLoadPlan foods and notes', () => {
  it('rounds every carb target to the nearest 5 g', () => {
    const plan = buildCarbLoadPlan({ weightKg: 67.4 }, 3.5 * 3600, RACE_DATE);
    for (const day of plan.days) {
      expect(day.carbGrams % 5).toBe(0);
    }
    expect(plan.raceMorning.carbGrams % 5).toBe(0);
  });

  it('keeps carbGramsPerKg consistent with the rounded gram target', () => {
    const plan = buildCarbLoadPlan({ weightKg: 58 }, 3.5 * 3600, RACE_DATE);
    for (const day of plan.days) {
      expect(day.carbGramsPerKg).toBeCloseTo(day.carbGrams / 58, 1);
    }
  });

  it('suggests example foods that approach but never exceed the day target', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 3.5 * 3600, RACE_DATE);
    for (const day of plan.days) {
      const sum = totalCarbs(day.exampleFoods);
      expect(day.exampleFoods.length).toBeGreaterThan(0);
      expect(sum).toBeLessThanOrEqual(day.carbGrams);
      // The smallest portion in the catalogue is 16 g, so the gap stays under it.
      expect(sum).toBeGreaterThan(day.carbGrams - 16);
      for (const food of day.exampleFoods) {
        expect(food.carbGrams).toBeGreaterThan(0);
        expect(food.servings).toBeGreaterThanOrEqual(1);
        expect(food.name.id).toMatch(/^fuel\.foods\.\w+\.name$/);
        expect(food.portion.id).toMatch(/^fuel\.foods\.\w+\.portion$/);
      }
      const names = day.exampleFoods.map((food) => food.name.id);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('keeps bulk dried fruit out of the last day and the race morning', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 3.5 * 3600, RACE_DATE);
    const lastDay = plan.days[plan.days.length - 1];
    expect(lastDay.exampleFoods.map((food) => food.name.id)).not.toContain(
      'fuel.foods.raisins.name',
    );
    expect(plan.raceMorning.exampleFoods.map((food) => food.name.id)).not.toContain(
      'fuel.foods.raisins.name',
    );
  });

  it('counts multiple servings of the same food on one row', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 3.5 * 3600, RACE_DATE);
    const pasta = plan.days[1].exampleFoods.find(
      (food) => food.name.id === 'fuel.foods.pasta.name',
    );
    expect(pasta).toBeDefined();
    expect(pasta?.servings).toBe(3);
    expect(pasta?.portion.id).toBe('fuel.foods.pasta.portion');
    expect(pasta?.carbGrams).toBe(180);
  });

  it('still produces a usable list for a very large athlete', () => {
    const plan = buildCarbLoadPlan({ weightKg: 120 }, 4 * 3600, RACE_DATE);
    expect(plan.days[1].carbGrams).toBe(1440);
    const sum = totalCarbs(plan.days[1].exampleFoods);
    expect(sum).toBeGreaterThan(1200);
    expect(sum).toBeLessThanOrEqual(1440);
    expect(plan.days[1].exampleFoods.length).toBeLessThanOrEqual(12);
  });

  it('covers fibre, fat, protein, tapering and water weight in the guidance', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 3.5 * 3600, RACE_DATE);
    expect(ids(plan.guidance)).toEqual([
      'fuel.carbLoad.guidance.full',
      'fuel.carbLoad.guidance.cutFibre',
      'fuel.carbLoad.guidance.keepFatLow',
      'fuel.carbLoad.guidance.protein',
      'fuel.carbLoad.guidance.taper',
      'fuel.carbLoad.guidance.scaleGain',
      'fuel.carbLoad.guidance.drinkEnough',
      'fuel.carbLoad.guidance.nothingNew',
    ]);
    // 10-12 g/kg/day for a full load, and 1.2-1.6 g/kg of protein for 70 kg.
    expect(valuesOf(plan.guidance, 'fuel.carbLoad.guidance.full')).toEqual({
      min: 10,
      max: 12,
    });
    expect(valuesOf(plan.guidance, 'fuel.carbLoad.guidance.protein')).toEqual({
      minPerKg: 1.2,
      maxPerKg: 1.6,
      minGrams: 85,
      maxGrams: 110,
    });
    expect(valuesOf(plan.guidance, 'fuel.carbLoad.guidance.scaleGain')).toEqual({
      low: 1,
      high: 2,
    });
  });

  it('states the loading days and the range for a moderate load', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 6300, RACE_DATE);
    expect(valuesOf(plan.guidance, 'fuel.carbLoad.guidance.moderate')).toEqual({
      min: 7,
      max: 10,
      days: 2,
    });
  });

  it('tells the athlete to cut fibre hard on the final day only', () => {
    const plan = buildCarbLoadPlan(PROFILE_70, 3.5 * 3600, RACE_DATE);
    expect(ids(plan.days[1].notes)).toContain('fuel.carbLoad.notes.lastDayFibre');
    expect(
      valuesOf(plan.days[1].notes, 'fuel.carbLoad.notes.expectedScaleGain'),
    ).toEqual({ low: 1, high: 2 });
    expect(ids(plan.days[0].notes)).toContain(
      'fuel.carbLoad.notes.startCuttingFibre',
    );
    expect(ids(plan.days[0].notes)).not.toContain('fuel.carbLoad.notes.lastDayFibre');
  });

  it('falls back to 70 kg when the profile has no usable body mass', () => {
    expect(buildCarbLoadPlan({ weightKg: 0 }, 6300, RACE_DATE).days.map((d) => d.carbGrams)).toEqual(
      [490, 700],
    );
    expect(
      buildCarbLoadPlan({ weightKg: Number.NaN }, 6300, RACE_DATE).days.map((d) => d.carbGrams),
    ).toEqual([490, 700]);
  });
});

describe('buildCarbLoadPlan race morning meal', () => {
  it('defaults to 2 g/kg 3 h before the start', () => {
    const meal = buildCarbLoadPlan(PROFILE_70, 6300, RACE_DATE).raceMorning;
    expect(meal.hoursBefore).toBe(3);
    expect(meal.carbGrams).toBe(140);
    expect(meal.carbGramsPerKg).toBe(2);
  });

  it('scales with body mass', () => {
    expect(buildCarbLoadPlan({ weightKg: 50 }, 6300, RACE_DATE).raceMorning.carbGrams).toBe(100);
    expect(buildCarbLoadPlan({ weightKg: 91 }, 6300, RACE_DATE).raceMorning.carbGrams).toBe(180);
  });

  it('is identical whatever the loading intensity', () => {
    const short = buildCarbLoadPlan(PROFILE_70, 3000, RACE_DATE).raceMorning;
    const long = buildCarbLoadPlan(PROFILE_70, 14400, RACE_DATE).raceMorning;
    expect(short).toEqual(long);
  });

  it('states the carbohydrate range, the fibre and fat limits and the last-hour top-up', () => {
    const notes = buildCarbLoadPlan(PROFILE_70, 6300, RACE_DATE).raceMorning.notes;
    expect(ids(notes)).toEqual([
      'fuel.carbLoad.morning.range',
      'fuel.carbLoad.morning.lowFibre',
      'fuel.carbLoad.morning.topUp',
      'fuel.carbLoad.morning.sipFluid',
    ]);
    expect(valuesOf(notes, 'fuel.carbLoad.morning.range')).toEqual({
      gPerKg: 2,
      hours: 3,
    });
  });

  it('suggests breakfast foods that fit under the target', () => {
    const meal = buildCarbLoadPlan(PROFILE_70, 6300, RACE_DATE).raceMorning;
    expect(meal.exampleFoods.length).toBeGreaterThan(0);
    expect(totalCarbs(meal.exampleFoods)).toBeLessThanOrEqual(meal.carbGrams);
    expect(totalCarbs(meal.exampleFoods)).toBeGreaterThan(meal.carbGrams - 16);
    // Nothing fatty or heavy in a pre-race breakfast.
    const names = meal.exampleFoods.map((food) => food.name.id);
    expect(names).not.toContain('fuel.foods.pancakes.name');
    expect(names).not.toContain('fuel.foods.pasta.name');
    expect(names).not.toContain('fuel.foods.potatoes.name');
  });
});

// ---------------------------------------------------------------------------
// buildHydrationPlan
// ---------------------------------------------------------------------------

describe('buildHydrationPlan sweat rate source', () => {
  it('uses a measured sweat rate when the profile has one', () => {
    const plan = buildHydrationPlan({ weightKg: 70, sweatRateLPerH: 1.5 }, NEUTRAL, 6300, 5);
    expect(plan.sweatRateIsMeasured).toBe(true);
    expect(plan.estimatedSweatRateLPerH).toBe(1.5);
  });

  it('falls back to the model when no sweat rate is given', () => {
    const plan = buildHydrationPlan(PROFILE_70, NEUTRAL, 6300, 5);
    expect(plan.sweatRateIsMeasured).toBe(false);
    expect(plan.estimatedSweatRateLPerH).toBe(estimateSweatRate(PROFILE_70, NEUTRAL, 5));
  });

  it('ignores a zero or negative measured sweat rate', () => {
    for (const sweatRateLPerH of [0, -1, Number.NaN]) {
      const plan = buildHydrationPlan({ weightKg: 70, sweatRateLPerH }, NEUTRAL, 6300, 5);
      expect(plan.sweatRateIsMeasured).toBe(false);
      expect(plan.estimatedSweatRateLPerH).toBe(1.23);
    }
  });

  it('warns that an unmeasured sweat rate is only modelled', () => {
    const estimated = buildHydrationPlan(PROFILE_70, NEUTRAL, 6300, 5);
    expect(ids(estimated.warnings)).toContain(
      'fuel.hydration.warnings.sweatRateModelled',
    );
    const measured = buildHydrationPlan({ weightKg: 70, sweatRateLPerH: 1.2 }, NEUTRAL, 6300, 5);
    expect(ids(measured.warnings)).not.toContain(
      'fuel.hydration.warnings.sweatRateModelled',
    );
  });
});

describe('buildHydrationPlan in-race targets', () => {
  // A 1:45 race sits past the short-race caps, so these exercise the
  // replacement formula itself rather than the duration ceilings.
  const LONG_ENOUGH_SECONDS = 6300;

  it('replaces 70% of sweat losses between the 300 and 800 ml/h bounds', () => {
    const rates: [number, number][] = [
      [0.25, 300], // measured cold-weather rate, floored
      [0.4, 300], // 280 ml/h floored to 300
      [0.5, 350],
      [1.0, 700],
      [1.5, 800], // 1050 ml/h capped
      [2.4, 800],
    ];
    for (const [sweatRateLPerH, expected] of rates) {
      const plan = buildHydrationPlan(
        { weightKg: 70, sweatRateLPerH },
        NEUTRAL,
        LONG_ENOUGH_SECONDS,
        5,
      );
      expect(plan.inRaceFluidMlPerHour).toBe(expected);
      expect(plan.inRaceFluidMlPerHour).toBeLessThanOrEqual(plan.maxFluidMlPerHour);
    }
  });

  it('caps fluid and sodium far lower for races too short to build a deficit', () => {
    const sweaty = { weightKg: 70, sweatRateLPerH: 1.6 };

    // Under 45 min: drink-to-thirst territory.
    const sprint = buildHydrationPlan(sweaty, NEUTRAL, 40 * 60, 4);
    expect(sprint.inRaceFluidMlPerHour).toBe(300);
    expect(sprint.inRaceSodiumMgPerHour).toBe(200);
    expect(ids(sprint.warnings)).toContain('fuel.hydration.warnings.shortRace');

    // 45-75 min: a middle ceiling.
    const tenK = buildHydrationPlan(sweaty, NEUTRAL, 60 * 60, 4);
    expect(tenK.inRaceFluidMlPerHour).toBe(500);
    expect(tenK.inRaceSodiumMgPerHour).toBe(300);

    // Past 75 min the caps lift and the replacement formula takes over.
    const half = buildHydrationPlan(sweaty, NEUTRAL, LONG_ENOUGH_SECONDS, 4);
    expect(half.inRaceFluidMlPerHour).toBe(800);
    expect(half.inRaceSodiumMgPerHour).toBe(700); // 1.6 * 900 * 0.5 = 720, to nearest 50
    expect(ids(half.warnings)).not.toContain('fuel.hydration.warnings.shortRace');
  });

  it('always reports 800 ml/h as the hard fluid ceiling', () => {
    expect(buildHydrationPlan(PROFILE_70, NEUTRAL, 6300, 5).maxFluidMlPerHour).toBe(800);
  });

  it('replaces about half of sodium losses, clamped to 200-1200 mg/h', () => {
    const rates: [number, number][] = [
      [0.4, 200], // 180 mg/h floored
      [1.0, 450],
      [2.0, 900],
      [3.0, 1200], // 1350 mg/h capped
    ];
    for (const [sweatRateLPerH, expected] of rates) {
      const plan = buildHydrationPlan({ weightKg: 70, sweatRateLPerH }, NEUTRAL, LONG_ENOUGH_SECONDS, 5);
      expect(plan.inRaceSodiumMgPerHour).toBe(expected);
      expect(plan.inRaceSodiumMgPerHour % 50).toBe(0);
    }
  });

  it('uses a salty sweater profile when one is given', () => {
    const salty = buildHydrationPlan(
      { weightKg: 70, sweatRateLPerH: 1.0, sweatSodiumMgPerL: 1500 },
      NEUTRAL,
      LONG_ENOUGH_SECONDS,
      5,
    );
    expect(salty.inRaceSodiumMgPerHour).toBe(750);
  });

  it('clamps an implausible sweat sodium concentration into the 200-2000 mg/L range', () => {
    const high = buildHydrationPlan(
      { weightKg: 70, sweatRateLPerH: 1.0, sweatSodiumMgPerL: 9000 },
      NEUTRAL,
      LONG_ENOUGH_SECONDS,
      5,
    );
    expect(high.inRaceSodiumMgPerHour).toBe(1000); // 1.0 * 2000 * 0.5
    const low = buildHydrationPlan(
      { weightKg: 70, sweatRateLPerH: 2.0, sweatSodiumMgPerL: 10 },
      NEUTRAL,
      LONG_ENOUGH_SECONDS,
      5,
    );
    expect(low.inRaceSodiumMgPerHour).toBe(200); // 2.0 * 200 * 0.5, floored
  });

  it('defaults sweat sodium to 900 mg/L', () => {
    const explicit = buildHydrationPlan(
      { weightKg: 70, sweatRateLPerH: 1.2, sweatSodiumMgPerL: 900 },
      NEUTRAL,
      6300,
      5,
    );
    const implicit = buildHydrationPlan({ weightKg: 70, sweatRateLPerH: 1.2 }, NEUTRAL, 6300, 5);
    expect(implicit.inRaceSodiumMgPerHour).toBe(explicit.inRaceSodiumMgPerHour);
    expect(implicit.inRaceSodiumMgPerHour).toBe(550); // 1.2 * 900 * 0.5 = 540 -> 550
  });

  it('scales total sweat loss with race duration', () => {
    const plan = buildHydrationPlan({ weightKg: 70, sweatRateLPerH: 1.2 }, NEUTRAL, 7200, 5);
    expect(plan.estimatedSweatLossL).toBe(2.4);
  });

  it('handles a zero-length race without dividing by zero', () => {
    const plan = buildHydrationPlan(PROFILE_70, NEUTRAL, 0, 5);
    expect(plan.estimatedSweatLossL).toBe(0);
    expect(plan.projectedBodyMassLossPct).toBe(0);
    expect(plan.inRaceFluidMlPerHour).toBeGreaterThan(0);
  });
});

describe('buildHydrationPlan pre-race steps', () => {
  it('targets 40 ml/kg the day before, rounded to the nearest 100 ml', () => {
    expect(buildHydrationPlan(PROFILE_70, NEUTRAL, 6300, 5).dayBeforeFluidMl).toBe(2800);
    expect(buildHydrationPlan({ weightKg: 68 }, NEUTRAL, 6300, 5).dayBeforeFluidMl).toBe(2700);
    expect(buildHydrationPlan({ weightKg: 55 }, NEUTRAL, 6300, 5).dayBeforeFluidMl).toBe(2200);
  });

  it('gives three steps at 4 h, 2 h and 20 min out', () => {
    const steps = buildHydrationPlan(PROFILE_70, NEUTRAL, 6300, 5).preRace;
    expect(steps).toHaveLength(3);
    expect(steps.map((step) => step.hoursBefore)).toEqual([4, 2, 0.33]);
    expect(steps.map((step) => step.fluidMl)).toEqual([420, 280, 200]);
    expect(steps.map((step) => step.labelMessage)).toEqual([
      { id: 'fuel.hydration.step.hoursBefore', values: { hours: 4 } },
      { id: 'fuel.hydration.step.hoursBefore', values: { hours: 2 } },
      { id: 'fuel.hydration.step.minutesBefore', values: { minutes: 20 } },
    ]);
  });

  it('attaches retention sodium to the 4 h and 2 h steps only', () => {
    const steps = buildHydrationPlan(PROFILE_70, NEUTRAL, 6300, 5).preRace;
    expect(steps[0].sodiumMg).toBe(650); // 420 ml * 1.5 mg/ml -> 630 -> 650
    expect(steps[1].sodiumMg).toBe(400); // 280 ml * 1.5 mg/ml -> 420 -> 400
    expect(steps[2].sodiumMg).toBe(0);
    for (const step of steps) {
      expect(step.sodiumMg).toBeLessThanOrEqual(1000);
      expect(step.sodiumMg % 50).toBe(0);
    }
  });

  it('keeps pre-load sodium inside 400-1000 mg for very small and very large athletes', () => {
    const small = buildHydrationPlan({ weightKg: 45 }, NEUTRAL, 6300, 5).preRace;
    expect(small[0].sodiumMg).toBe(400); // 270 ml * 1.5 = 405 -> 400
    expect(small[1].sodiumMg).toBe(400); // 180 ml * 1.5 = 270, floored to 400
    const large = buildHydrationPlan({ weightKg: 120 }, NEUTRAL, 6300, 5).preRace;
    expect(large[0].fluidMl).toBe(720);
    expect(large[0].sodiumMg).toBe(1000); // 720 ml * 1.5 = 1080, capped
  });

  it('frames the 2 h step as conditional and stops volume 1 h out', () => {
    const steps = buildHydrationPlan(PROFILE_70, NEUTRAL, 6300, 5).preRace;
    expect(ids(steps[1].notes)).toEqual([
      'fuel.hydration.notes.twoHourConditional',
      'fuel.hydration.notes.stopVolumes',
    ]);
    expect(ids(steps[2].notes)).toEqual([
      'fuel.hydration.notes.sipFinal',
      'fuel.hydration.notes.topUpNotCatchUp',
    ]);
  });

  it('carries the day-before volume into the 4 h step', () => {
    const steps = buildHydrationPlan(PROFILE_70, NEUTRAL, 6300, 5).preRace;
    expect(ids(steps[0].notes)).toEqual([
      'fuel.hydration.notes.preLoadSodium',
      'fuel.hydration.notes.dayBeforeSpread',
    ]);
    expect(valuesOf(steps[0].notes, 'fuel.hydration.notes.dayBeforeSpread')).toEqual({
      ml: 2800,
    });
  });
});

describe('buildHydrationPlan warnings', () => {
  it('projects the fluid deficit as a percentage of body mass', () => {
    // 1.2 L/h over 1.75 h = 2.1 L lost; 800 ml/h replaces 1.4 L; 0.7 L / 70 kg = 1.0%
    const plan = buildHydrationPlan({ weightKg: 70, sweatRateLPerH: 1.2 }, NEUTRAL, 6300, 5);
    expect(plan.projectedBodyMassLossPct).toBe(1);
    expect(ids(plan.warnings)).not.toContain('fuel.hydration.warnings.bodyMassLoss');
  });

  it('warns when the projected deficit passes 2% of body mass', () => {
    // 2.0 L/h over 3.5 h = 7 L lost; 800 ml/h replaces 2.8 L; 4.2 L / 70 kg = 6%
    const plan = buildHydrationPlan({ weightKg: 70, sweatRateLPerH: 2.0 }, NEUTRAL, 12600, 5);
    expect(plan.projectedBodyMassLossPct).toBe(6);
    expect(valuesOf(plan.warnings, 'fuel.hydration.warnings.bodyMassLoss')).toEqual({
      pct: 6,
      threshold: 2,
    });
  });

  it('warns about hyponatraemia when the plan would out-drink the sweat losses', () => {
    // A 0.25 L/h measured rate meets the 300 ml/h floor, which is more than is lost.
    const plan = buildHydrationPlan({ weightKg: 70, sweatRateLPerH: 0.25 }, NEUTRAL, 10800, 5);
    expect(plan.projectedBodyMassLossPct).toBeLessThan(0);
    expect(ids(plan.warnings)).toContain(HYPONATRAEMIA_WARNING_ID);
    // The view keys the loudest styling off this exact id in every language.
    expect(HYPONATRAEMIA_WARNING_ID).toBe('fuel.hydration.warnings.hyponatraemia');
  });

  it('adds a heat warning from 25 C upwards', () => {
    const warm = buildHydrationPlan(PROFILE_70, { temperatureC: 24, humidityPct: 60 }, 6300, 5);
    expect(ids(warm.warnings)).not.toContain('fuel.hydration.warnings.heat');
    const hot = buildHydrationPlan(PROFILE_70, { temperatureC: 28, humidityPct: 60 }, 6300, 5);
    expect(valuesOf(hot.warnings, 'fuel.hydration.warnings.heat')).toEqual({
      temperature: 28,
    });
  });

  it('always says that drinking to thirst is a valid strategy', () => {
    for (const seconds of [0, 3600, 6300, 14400]) {
      const plan = buildHydrationPlan(PROFILE_70, NEUTRAL, seconds, 5);
      expect(ids(plan.warnings)).toContain('fuel.hydration.warnings.drinkToThirst');
    }
  });
});

// ---------------------------------------------------------------------------
// buildInRaceFuelTargets
// ---------------------------------------------------------------------------

describe('buildInRaceFuelTargets carbohydrate bands', () => {
  const cases: [number, number][] = [
    [2400, 0], // 40 min
    [2699, 0],
    [2700, 15], // 45 min
    [4499, 15], // just under 75 min
    [4500, 30], // 75 min
    [7199, 30],
    [7200, 60], // 2 h
    [8999, 60],
    [9000, 75], // 2.5 h
    [10799, 75],
    [10800, 90], // 3 h
    [14400, 90], // 4 h
  ];

  for (const [seconds, carbsPerHour] of cases) {
    it(`targets ${carbsPerHour} g/h for a ${seconds} s race`, () => {
      expect(
        buildInRaceFuelTargets(planInput({ raceDurationSeconds: seconds })).carbsPerHour,
      ).toBe(carbsPerHour);
    });
  }

  it('needs multiple transportable carbohydrates only above 60 g/h', () => {
    expect(
      buildInRaceFuelTargets(planInput({ raceDurationSeconds: 7200 }))
        .needsMultipleTransportableCarbs,
    ).toBe(false);
    expect(
      buildInRaceFuelTargets(planInput({ raceDurationSeconds: 9000 }))
        .needsMultipleTransportableCarbs,
    ).toBe(true);
    expect(
      buildInRaceFuelTargets(planInput({ raceDurationSeconds: 12600 }))
        .needsMultipleTransportableCarbs,
    ).toBe(true);
  });
});

describe('buildInRaceFuelTargets totals and servings', () => {
  it('carries nothing for a race under 45 min', () => {
    const targets = buildInRaceFuelTargets(planInput({ raceDurationSeconds: 2400 }));
    expect(targets.carbsPerHour).toBe(0);
    expect(targets.totalCarbGrams).toBe(0);
    expect(targets.servingCount).toBe(0);
    expect(ids(targets.guidance)).toEqual([
      'fuel.inRace.guidance.noCarbsNeeded',
      'fuel.inRace.guidance.practise',
    ]);
    // Fluid still matters even when carbohydrate does not.
    expect(targets.fluidMlPerHour).toBeGreaterThan(0);
  });

  it('totals carbohydrate over the race, rounded to the nearest 5 g', () => {
    // 3:30 marathon at 90 g/h
    const marathon = buildInRaceFuelTargets(planInput({ raceDurationSeconds: 12600 }));
    expect(marathon.totalCarbGrams).toBe(315);
    expect(marathon.servingCount).toBe(13); // round(315 / 25) = 12.6 -> 13
    // 1:45 half at 30 g/h
    const half = buildInRaceFuelTargets(planInput({ raceDurationSeconds: 6300 }));
    expect(half.totalCarbGrams).toBe(55); // 30 * 1.75 = 52.5 -> 55
    // round(55 / 25) = 2.2 -> 2. Ceiling would schedule 75 g against a 55 g
    // target, i.e. 40 g/h for a 30 g/h plan; the guidance adds a spare instead.
    expect(half.servingCount).toBe(2);
  });

  it('respects the serving size the athlete will actually carry', () => {
    const big = buildInRaceFuelTargets(
      planInput({ raceDurationSeconds: 12600, carbGramsPerServing: 40 }),
    );
    expect(big.carbGramsPerServing).toBe(40);
    expect(big.servingCount).toBe(8); // round(315 / 40) = 7.9 -> 8
    const small = buildInRaceFuelTargets(
      planInput({ raceDurationSeconds: 12600, carbGramsPerServing: 20 }),
    );
    expect(small.servingCount).toBe(16);
  });

  it('defaults the serving size to 25 g and ignores nonsense values', () => {
    expect(buildInRaceFuelTargets(planInput()).carbGramsPerServing).toBe(25);
    expect(
      buildInRaceFuelTargets(planInput({ carbGramsPerServing: 0 })).carbGramsPerServing,
    ).toBe(25);
    expect(
      buildInRaceFuelTargets(planInput({ carbGramsPerServing: -10 })).carbGramsPerServing,
    ).toBe(25);
  });

  it('carries fluid and sodium straight over from the hydration plan', () => {
    const input = planInput({ raceDurationSeconds: 12600 });
    const targets = buildInRaceFuelTargets(input);
    const hydration = buildHydrationPlan(input.profile, input.conditions, 12600, 5);
    expect(targets.fluidMlPerHour).toBe(hydration.inRaceFluidMlPerHour);
    expect(targets.sodiumMgPerHour).toBe(hydration.inRaceSodiumMgPerHour);
    expect(targets.totalFluidMl).toBe(2800); // 800 ml/h * 3.5 h
    expect(targets.totalSodiumMg).toBe(1950); // 550 mg/h * 3.5 h -> 1925 -> 1950
    expect(targets.totalFluidMl % 10).toBe(0);
    expect(targets.totalSodiumMg % 50).toBe(0);
  });

  it('sanitizes a negative or non-finite duration to zero', () => {
    for (const raceDurationSeconds of [-60, Number.NaN]) {
      const targets = buildInRaceFuelTargets(planInput({ raceDurationSeconds }));
      expect(targets.raceDurationSeconds).toBe(0);
      expect(targets.totalCarbGrams).toBe(0);
      expect(targets.totalFluidMl).toBe(0);
      expect(targets.totalSodiumMg).toBe(0);
    }
  });
});

describe('buildInRaceFuelTargets guidance', () => {
  it('suggests a mouth rinse for a 45-75 min race', () => {
    const targets = buildInRaceFuelTargets(planInput({ raceDurationSeconds: 3600 }));
    expect(targets.carbsPerHour).toBe(15);
    expect(valuesOf(targets.guidance, 'fuel.inRace.guidance.mouthRinse')).toEqual({
      carbsPerHour: 15,
    });
  });

  it('spells out the serving cadence', () => {
    const targets = buildInRaceFuelTargets(planInput({ raceDurationSeconds: 12600 }));
    // 13 servings across 210 min is one about every 16 min.
    expect(valuesOf(targets.guidance, 'fuel.inRace.guidance.servings')).toEqual({
      count: 13,
      grams: 25,
      interval: 16,
    });
  });

  it('requires gut training and a 2:1 glucose:fructose blend above 60 g/h', () => {
    const guidance = buildInRaceFuelTargets(
      planInput({ raceDurationSeconds: 12600 }),
    ).guidance;
    expect(ids(guidance)).toContain('fuel.inRace.guidance.multipleTransportable');
    expect(ids(guidance)).toContain('fuel.inRace.guidance.gutTraining');
    expect(
      valuesOf(guidance, 'fuel.inRace.guidance.multipleTransportable'),
    ).toEqual({ limit: 60 });
    expect(valuesOf(guidance, 'fuel.inRace.guidance.gutTraining')).toEqual({
      limit: 60,
    });
  });

  it('does not push a glucose:fructose blend at 60 g/h or below', () => {
    const guidance = buildInRaceFuelTargets(
      planInput({ raceDurationSeconds: 7200 }),
    ).guidance;
    expect(ids(guidance)).not.toContain('fuel.inRace.guidance.multipleTransportable');
    expect(ids(guidance)).not.toContain('fuel.inRace.guidance.gutTraining');
    expect(valuesOf(guidance, 'fuel.inRace.guidance.target')).toEqual({
      carbsPerHour: 60,
      total: 120,
    });
  });

  it('always ends with the practise-in-training reminder', () => {
    for (const seconds of [2400, 3600, 6300, 12600]) {
      const guidance = buildInRaceFuelTargets(planInput({ raceDurationSeconds: seconds })).guidance;
      expect(guidance[guidance.length - 1].id).toBe('fuel.inRace.guidance.practise');
    }
  });
});

// ---------------------------------------------------------------------------
// buildFuelingPlan
// ---------------------------------------------------------------------------

describe('buildFuelingPlan', () => {
  it('composes the three sub-plans without changing them', () => {
    const input = planInput({ raceDurationSeconds: 12600 });
    const plan = buildFuelingPlan(input);
    expect(plan.carbLoad).toEqual(buildCarbLoadPlan(input.profile, 12600, RACE_DATE));
    expect(plan.hydration).toEqual(
      buildHydrationPlan(input.profile, input.conditions, 12600, input.avgPaceMinPerKm),
    );
    expect(plan.inRace).toEqual(buildInRaceFuelTargets(input));
  });

  it('carries a disclaimer about medical advice and practising in training', () => {
    const plan = buildFuelingPlan(planInput());
    expect(plan.disclaimer).toEqual({ id: 'fuel.disclaimer' });
    // The caveat itself must survive translation, so both languages are checked.
    expect(enFuel.disclaimer).toContain('general sports-nutrition guidance');
    expect(enFuel.disclaimer).toContain('rather than individual medical or dietetic advice');
    expect(enFuel.disclaimer).toContain('practise every part of it in training');
    expect(fiFuel.disclaimer).toContain('lääketieteellistä');
    expect(fiFuel.disclaimer).toContain('ravitsemusterapeutin');
    for (const text of [enFuel.disclaimer, fiFuel.disclaimer]) {
      expect(text.endsWith('.')).toBe(true);
    }
  });

  it('produces a coherent plan for the Helsinki Half Marathon', () => {
    // 72 kg runner, 21.1 km in 1:45:30 at 5:00/km, 22 C and 65% RH
    const plan = buildFuelingPlan({
      profile: { weightKg: 72 },
      conditions: { temperatureC: 22, humidityPct: 65 },
      raceDurationSeconds: 6330,
      avgPaceMinPerKm: 5,
      raceDateIso: RACE_DATE,
    });

    expect(plan.carbLoad.intensity).toBe('moderate');
    expect(plan.carbLoad.days.map((day) => day.dateIso)).toEqual([
      '2026-08-20',
      '2026-08-21',
    ]);
    expect(plan.carbLoad.days.map((day) => day.carbGrams)).toEqual([505, 720]);
    expect(plan.carbLoad.raceMorning.carbGrams).toBe(145);

    expect(plan.hydration.sweatRateIsMeasured).toBe(false);
    expect(plan.hydration.estimatedSweatRateLPerH).toBeGreaterThan(1.1);
    expect(plan.hydration.estimatedSweatRateLPerH).toBeLessThan(1.6);
    expect(plan.hydration.dayBeforeFluidMl).toBe(2900);

    expect(plan.inRace.carbsPerHour).toBe(30);
    expect(plan.inRace.needsMultipleTransportableCarbs).toBe(false);
    expect(plan.inRace.servingCount).toBe(2); // round(55 / 25), plus a spare in the guidance
  });

  it('produces a coherent plan for a 4 h marathon in the heat', () => {
    const plan = buildFuelingPlan({
      profile: { weightKg: 80, sweatRateLPerH: 1.8, sweatSodiumMgPerL: 1200 },
      conditions: { temperatureC: 27, humidityPct: 70 },
      raceDurationSeconds: 4 * 3600,
      avgPaceMinPerKm: 5.7,
      raceDateIso: RACE_DATE,
      carbGramsPerServing: 30,
    });

    expect(plan.carbLoad.intensity).toBe('full');
    expect(plan.carbLoad.days.map((day) => day.carbGrams)).toEqual([800, 960]);
    expect(plan.carbLoad.expectedWeightGainKg).toEqual([1, 2]);

    expect(plan.hydration.sweatRateIsMeasured).toBe(true);
    expect(plan.hydration.estimatedSweatLossL).toBe(7.2);
    expect(plan.hydration.inRaceFluidMlPerHour).toBe(800);
    // 1.8 L/h * 1200 mg/L * 0.5 = 1080 mg/h, rounded to the nearest 50
    expect(plan.hydration.inRaceSodiumMgPerHour).toBe(1100);
    expect(plan.hydration.projectedBodyMassLossPct).toBe(5);
    expect(
      valuesOf(plan.hydration.warnings, 'fuel.hydration.warnings.bodyMassLoss'),
    ).toEqual({ pct: 5, threshold: 2 });

    expect(plan.inRace.carbsPerHour).toBe(90);
    expect(plan.inRace.totalCarbGrams).toBe(360);
    expect(plan.inRace.servingCount).toBe(12);
    expect(plan.inRace.needsMultipleTransportableCarbs).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Message coverage
// ---------------------------------------------------------------------------

/**
 * Look an id up in one language bundle. Plural keys are stored as `foo_one` and
 * `foo_other`, so a bare `foo` counts as present when either form exists.
 */
function hasKey(bundle: unknown, id: string): boolean {
  const path = id.replace(/^fuel\./, '').split('.');
  const last = path.pop() as string;
  let node: unknown = bundle;
  for (const part of path) {
    if (typeof node !== 'object' || node === null) return false;
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== 'object' || node === null) return false;
  const leaf = node as Record<string, unknown>;
  return (
    typeof leaf[last] === 'string' ||
    typeof leaf[`${last}_one`] === 'string' ||
    typeof leaf[`${last}_other`] === 'string'
  );
}

/** Every message a plan can emit, across the branches that produce them. */
function everyMessageId(): string[] {
  const collected: string[] = [];
  const inputs: FuelingPlanInput[] = [
    // Short race: no loading, no in-race carbohydrate, short-race fluid cap.
    planInput({ raceDurationSeconds: 2400 }),
    // 45-75 min: the mouth-rinse band.
    planInput({ raceDurationSeconds: 3600 }),
    // Half marathon: moderate load, no multiple-transportable carbohydrate.
    planInput({ raceDurationSeconds: 6300 }),
    // Hot marathon on a measured sweat rate: full load, heat and deficit warnings.
    {
      profile: { weightKg: 80, sweatRateLPerH: 1.8, sweatSodiumMgPerL: 1200 },
      conditions: { temperatureC: 27, humidityPct: 70 },
      raceDurationSeconds: 4 * 3600,
      avgPaceMinPerKm: 5.7,
      raceDateIso: RACE_DATE,
      carbGramsPerServing: 30,
    },
    // Barely sweating over a long race: the hyponatraemia warning.
    {
      profile: { weightKg: 70, sweatRateLPerH: 0.25 },
      conditions: NEUTRAL,
      raceDurationSeconds: 10800,
      avgPaceMinPerKm: 5,
      raceDateIso: RACE_DATE,
    },
  ];

  for (const input of inputs) {
    const plan = buildFuelingPlan(input);
    collected.push(plan.disclaimer.id);
    collected.push(...ids(plan.carbLoad.guidance));
    collected.push(...ids(plan.carbLoad.raceMorning.notes));
    for (const food of plan.carbLoad.raceMorning.exampleFoods) {
      collected.push(food.name.id, food.portion.id);
    }
    for (const day of plan.carbLoad.days) {
      collected.push(...ids(day.notes));
      for (const food of day.exampleFoods) collected.push(food.name.id, food.portion.id);
    }
    collected.push(...ids(plan.hydration.warnings));
    for (const step of plan.hydration.preRace) {
      collected.push(step.labelMessage.id, ...ids(step.notes));
    }
    collected.push(...ids(plan.inRace.guidance));
  }

  return [...new Set(collected)].sort();
}

describe('fuel message coverage', () => {
  it('emits ids that exist in both English and Finnish', () => {
    const emitted = everyMessageId();
    // A guard on the guard: the branches below have to actually be exercised.
    expect(emitted.length).toBeGreaterThan(40);
    expect(emitted).toContain(HYPONATRAEMIA_WARNING_ID);

    const missingEn = emitted.filter((id) => !hasKey(enFuel, id));
    const missingFi = emitted.filter((id) => !hasKey(fiFuel, id));
    expect(missingEn).toEqual([]);
    expect(missingFi).toEqual([]);
  });

  it('names every food in the catalogue in both languages', () => {
    // 16 catalogue foods, each with a name and a portion.
    const foodKeys = Object.keys(enFuel.foods).filter((key) => key !== 'repeatedPortion');
    expect(foodKeys).toHaveLength(16);
    expect(Object.keys(fiFuel.foods).sort()).toEqual(Object.keys(enFuel.foods).sort());
    for (const key of foodKeys) {
      for (const bundle of [enFuel, fiFuel]) {
        expect(hasKey(bundle, `fuel.foods.${key}.name`)).toBe(true);
        expect(hasKey(bundle, `fuel.foods.${key}.portion`)).toBe(true);
      }
    }
  });
});
