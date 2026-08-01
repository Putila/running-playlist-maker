import { describe, it, expect } from 'vitest';
import { generateTrainingPlan } from '../coach.ts';
import type { CoachInput } from '../../types/index.ts';

describe('generateTrainingPlan', () => {
  const baseInput: CoachInput = {
    eventType: 'half_marathon',
    goalDate: '2026-03-01',
    targetTime: '1:50:00',
    weeklyMileageKm: 25,
    longRunKm: 12,
    easyPace: '6:00',
  };

  it('creates a week-by-week plan with race week', () => {
    const plan = generateTrainingPlan(baseInput, new Date(2026, 0, 1));

    expect(plan.totalWeeks).toBe(9);
    expect(plan.weeks).toHaveLength(9);
    expect(plan.weeks[0].weekStart).toBe('2026-01-01');
    expect(plan.weeks[0].weekEnd).toBe('2026-01-07');
    // Focus and key workout are translation ids, never display text.
    expect(plan.weeks[8].focus).toBe('race');
    expect(plan.weeks[8].keyWorkout).toBe('raceDay');
    expect(plan.weeks[8].longRunKm).toBeGreaterThanOrEqual(21);
  });

  it('labels every week with a known focus and key workout id', () => {
    const plan = generateTrainingPlan(baseInput, new Date(2026, 0, 1));

    for (const week of plan.weeks) {
      expect(['base', 'build', 'peak', 'taper', 'race']).toContain(week.focus);
      expect([
        'easyStrides',
        'shortIntervals',
        'tempoIntervals',
        'tempoRun',
        'racePaceLongRun',
        'racePaceIntervals',
        'sharpeningStrides',
        'raceDay',
      ]).toContain(week.keyWorkout);
    }
  });

  it('picks the key workout from the event as well as the phase', () => {
    const fiveK = generateTrainingPlan(
      { ...baseInput, eventType: '5k' },
      new Date(2026, 0, 1),
    );
    const marathon = generateTrainingPlan(
      { ...baseInput, eventType: 'marathon' },
      new Date(2026, 0, 1),
    );

    expect(fiveK.weeks.find((week) => week.focus === 'build')?.keyWorkout).toBe(
      'shortIntervals',
    );
    expect(marathon.weeks.find((week) => week.focus === 'peak')?.keyWorkout).toBe(
      'racePaceLongRun',
    );
  });

  it('calculates target pace from the goal time', () => {
    const plan = generateTrainingPlan(
      { ...baseInput, eventType: '10k', targetTime: '0:50:00', goalDate: '2026-02-12' },
      new Date(2026, 0, 1),
    );

    expect(plan.targetPaceMinPerKm).toBeCloseTo(5, 4);
  });

  it('caps long run to a share of weekly mileage for non-race weeks', () => {
    const plan = generateTrainingPlan(
      { ...baseInput, weeklyMileageKm: 30, longRunKm: 18 },
      new Date(2026, 0, 1),
    );
    const buildWeek = plan.weeks.find((week) => week.focus === 'build');
    expect(buildWeek).toBeDefined();
    if (buildWeek) {
      expect(buildWeek.longRunKm).toBeLessThanOrEqual(buildWeek.totalKm * 0.6 + 0.01);
    }
  });

  it('throws when the goal date is not in the future', () => {
    expect(() =>
      generateTrainingPlan(baseInput, new Date(2026, 2, 2)),
    ).toThrow('Goal date must be in the future.');
  });
});
