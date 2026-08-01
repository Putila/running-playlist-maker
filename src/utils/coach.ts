import { parsePace, parseTime } from './pace.ts';
import { addDays, parseLocalDate, toIsoDateString } from './raceDates.ts';
import type { CoachInput, GoalEventType, TrainingPlan, TrainingWeek } from '../types/index.ts';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

export const EVENT_DISTANCE_KM: Record<GoalEventType, number> = {
  '5k': 5,
  '10k': 10,
  half_marathon: 21.1,
  marathon: 42.2,
};

const PEAK_WEEKLY_MULTIPLIER: Record<GoalEventType, number> = {
  '5k': 1.2,
  '10k': 1.3,
  half_marathon: 1.4,
  marathon: 1.5,
};

const PEAK_LONG_RUN_KM: Record<GoalEventType, number> = {
  '5k': 10,
  '10k': 16,
  half_marathon: 21,
  marathon: 32,
};

// Date primitives live in raceDates.ts so the coach and the fuelling planner
// agree on how a 'YYYY-MM-DD' race date maps onto a local calendar day.
export { parseLocalDate, toIsoDateString, addDays } from './raceDates.ts';

/**
 * The phase a training week belongs to. These are ids, not labels: the plan is
 * generated once and then read in whichever language the app is speaking, so
 * every week carries a key the UI resolves rather than a sentence of English.
 */
export type TrainingFocusId = 'base' | 'build' | 'peak' | 'taper' | 'race';

/** The week's headline session, as an id resolved to text by the UI. */
export type KeyWorkoutId =
  | 'easyStrides'
  | 'shortIntervals'
  | 'tempoIntervals'
  | 'tempoRun'
  | 'racePaceLongRun'
  | 'racePaceIntervals'
  | 'sharpeningStrides'
  | 'raceDay';

function roundToSingleDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function getKeyWorkout(focus: TrainingFocusId, eventType: GoalEventType): KeyWorkoutId {
  if (focus === 'base') return 'easyStrides';
  if (focus === 'build') {
    if (eventType === '5k') return 'shortIntervals';
    if (eventType === '10k') return 'tempoIntervals';
    return 'tempoRun';
  }
  if (focus === 'peak') {
    if (eventType === 'marathon') return 'racePaceLongRun';
    return 'racePaceIntervals';
  }
  if (focus === 'taper') return 'sharpeningStrides';
  return 'raceDay';
}

export function generateTrainingPlan(input: CoachInput, startDate = new Date()): TrainingPlan {
  const startDay = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const goalDay = parseLocalDate(input.goalDate);
  const diffMs = goalDay.getTime() - startDay.getTime();
  if (diffMs <= 0) {
    throw new Error('Goal date must be in the future.');
  }

  const totalWeeks = Math.max(1, Math.ceil(diffMs / MS_PER_WEEK));
  const taperWeeks = totalWeeks >= 8 ? 2 : 1;
  const raceWeekIndex = totalWeeks - 1;
  const buildWeeks = Math.max(0, totalWeeks - taperWeeks - 1);

  const eventDistance = EVENT_DISTANCE_KM[input.eventType];
  const targetTimeSeconds = parseTime(input.targetTime);
  const targetPaceMinPerKm = targetTimeSeconds / 60 / eventDistance;
  const easyPaceMinPerKm = parsePace(input.easyPace);

  const peakWeeklyKm = roundToSingleDecimal(
    Math.max(input.weeklyMileageKm, input.weeklyMileageKm * PEAK_WEEKLY_MULTIPLIER[input.eventType]),
  );
  const peakLongRunKm = roundToSingleDecimal(
    Math.max(input.longRunKm, PEAK_LONG_RUN_KM[input.eventType]),
  );

  const weeks: TrainingWeek[] = [];

  for (let weekIndex = 0; weekIndex < totalWeeks; weekIndex += 1) {
    const weekStart = addDays(startDay, weekIndex * 7);
    const weekEnd = addDays(weekStart, 6);
    let totalKm = peakWeeklyKm;
    let longRunKm = peakLongRunKm;
    let focus: TrainingFocusId = 'build';

    if (weekIndex === raceWeekIndex) {
      totalKm = peakWeeklyKm * 0.4;
      longRunKm = eventDistance;
      focus = 'race';
    } else if (weekIndex >= raceWeekIndex - taperWeeks) {
      const taperIndex = weekIndex - (raceWeekIndex - taperWeeks);
      const taperFraction = taperWeeks === 1 ? 0.6 : taperIndex === 0 ? 0.75 : 0.6;
      totalKm = peakWeeklyKm * taperFraction;
      longRunKm = peakLongRunKm * (taperWeeks === 1 ? 0.7 : taperIndex === 0 ? 0.8 : 0.6);
      focus = 'taper';
    } else {
      const buildProgress = buildWeeks <= 1 ? 1 : weekIndex / buildWeeks;
      totalKm = input.weeklyMileageKm + (peakWeeklyKm - input.weeklyMileageKm) * buildProgress;
      longRunKm = input.longRunKm + (peakLongRunKm - input.longRunKm) * buildProgress;
      focus = buildProgress < 0.35 ? 'base' : buildProgress < 0.7 ? 'build' : 'peak';
    }

    totalKm = roundToSingleDecimal(totalKm);
    longRunKm = roundToSingleDecimal(longRunKm);

    if (focus !== 'race') {
      longRunKm = Math.min(longRunKm, roundToSingleDecimal(totalKm * 0.6));
    } else {
      totalKm = Math.max(totalKm, longRunKm);
    }

    weeks.push({
      weekIndex,
      weekStart: toIsoDateString(weekStart),
      weekEnd: toIsoDateString(weekEnd),
      totalKm,
      longRunKm,
      focus,
      keyWorkout: getKeyWorkout(focus, input.eventType),
    });
  }

  return {
    eventType: input.eventType,
    goalDate: input.goalDate,
    targetTimeSeconds,
    targetPaceMinPerKm,
    easyPaceMinPerKm,
    totalWeeks,
    peakWeeklyKm,
    peakLongRunKm,
    weeks,
  };
}
