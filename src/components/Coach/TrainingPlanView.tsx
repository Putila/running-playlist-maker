import { useEffect, useMemo, useRef, useState } from 'react';

import Icon from '../ui/Icon.tsx';
import Stat from '../ui/Stat.tsx';
import { usePersistentState } from '../../hooks/usePersistentState.ts';
import { formatPace, formatTotalTime, parsePace, parseTime } from '../../utils/pace.ts';
import {
  EVENT_DISTANCE_KM,
  generateTrainingPlan,
  parseLocalDate,
  toIsoDateString,
} from '../../utils/coach.ts';
import { formatShortDate, formatWeekdayShortDate } from '../../utils/raceDates.ts';
import type { CoachInput, GoalEventType, TrainingPlan } from '../../types/index.ts';

/** Everything the training view borrows from the race being planned. */
export interface TrainingDefaults {
  eventType: GoalEventType;
  goalDateIso: string;
  targetTimeSeconds: number;
  /** The race in the rest of the app; its week is flagged in the list. */
  raceDateIso: string;
}

interface TrainingPlanViewProps {
  defaults: TrainingDefaults;
}

interface CoachFormState {
  eventType: GoalEventType;
  goalDate: string;
  targetTime: string;
  weeklyMileageKm: string;
  longRunKm: string;
  easyPace: string;
}

interface ValidationResult {
  input: CoachInput | null;
  errors: string[];
}

const EVENT_LABELS: Record<GoalEventType, string> = {
  '5k': '5K',
  '10k': '10K',
  half_marathon: 'Half Marathon',
  marathon: 'Marathon',
};

/** Focus colours, so a glance down the weeks shows the shape of the block. */
const FOCUS_CLASS: Record<string, string> = {
  Base: 'plan-badge-base',
  Build: 'plan-badge-build',
  Peak: 'plan-badge-peak',
  Taper: 'plan-badge-taper',
  Race: 'plan-badge-race',
};

const STORAGE_KEY = 'coach_form';

/** Easy running sits roughly this far above goal pace for most runners. */
const EASY_PACE_OFFSET_MIN_PER_KM = 1.25;

/** Weekly volume and long run cannot be derived from a goal, so they start here. */
const DEFAULT_WEEKLY_KM = '25';
const DEFAULT_LONG_RUN_KM = '12';

function initialFormState(defaults: TrainingDefaults): CoachFormState {
  const targetPace =
    defaults.targetTimeSeconds / 60 / EVENT_DISTANCE_KM[defaults.eventType];
  return {
    eventType: defaults.eventType,
    goalDate: defaults.goalDateIso,
    targetTime: formatTotalTime(defaults.targetTimeSeconds),
    weeklyMileageKm: DEFAULT_WEEKLY_KM,
    longRunKm: DEFAULT_LONG_RUN_KM,
    easyPace: formatPace(targetPace + EASY_PACE_OFFSET_MIN_PER_KM),
  };
}

/**
 * Validation is unchanged from the original desktop coach screen: same checks,
 * same messages, same order, so a plan that generated before still generates.
 */
function validateFormState(state: CoachFormState): ValidationResult {
  const errors: string[] = [];

  let weeklyMileageKm = Number(state.weeklyMileageKm);
  let longRunKm = Number(state.longRunKm);

  if (!state.goalDate) {
    errors.push('Goal date is required.');
  }
  if (!state.targetTime) {
    errors.push('Target time is required.');
  }
  if (!state.weeklyMileageKm) {
    errors.push('Current weekly mileage is required.');
  }
  if (!state.longRunKm) {
    errors.push('Current long run distance is required.');
  }
  if (!state.easyPace) {
    errors.push('Current easy pace is required.');
  }

  if (!Number.isFinite(weeklyMileageKm) || weeklyMileageKm <= 0) {
    errors.push('Weekly mileage must be a positive number.');
    weeklyMileageKm = 0;
  }

  if (!Number.isFinite(longRunKm) || longRunKm <= 0) {
    errors.push('Long run distance must be a positive number.');
    longRunKm = 0;
  }

  if (weeklyMileageKm > 0 && longRunKm > weeklyMileageKm * 0.7) {
    errors.push('Long run should be at most 70% of weekly mileage.');
  }

  if (state.goalDate) {
    const goalDate = parseLocalDate(state.goalDate);
    if (Number.isNaN(goalDate.getTime())) {
      errors.push('Goal date format is invalid.');
    } else {
      const today = new Date();
      const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      if (goalDate.getTime() <= todayStart.getTime()) {
        errors.push('Goal date must be in the future.');
      }
    }
  }

  if (state.targetTime) {
    try {
      parseTime(state.targetTime);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'Target time format is invalid.');
    }
  }

  if (state.easyPace) {
    try {
      parsePace(state.easyPace);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'Easy pace format is invalid.');
    }
  }

  if (errors.length > 0) {
    return { input: null, errors };
  }

  return {
    input: {
      eventType: state.eventType,
      goalDate: state.goalDate,
      targetTime: state.targetTime,
      weeklyMileageKm,
      longRunKm,
      easyPace: state.easyPace,
    },
    errors: [],
  };
}

function planFor(state: CoachFormState): TrainingPlan | null {
  const validation = validateFormState(state);
  if (!validation.input) return null;
  try {
    return generateTrainingPlan(validation.input);
  } catch {
    return null;
  }
}

/**
 * The training block on a phone: a form that folds away once it is filled in,
 * and one card per week instead of the six-column table this replaces.
 */
export default function TrainingPlanView({ defaults }: TrainingPlanViewProps) {
  const [formState, setFormState] = usePersistentState<CoachFormState>(
    STORAGE_KEY,
    initialFormState(defaults),
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [plan, setPlan] = useState<TrainingPlan | null>(() => planFor(formState));
  // The form only earns its space until there is a plan to look at.
  const [formOpen, setFormOpen] = useState(() => plan === null);

  const todayIso = useMemo(() => toIsoDateString(new Date()), []);
  const currentWeekRef = useRef<HTMLLIElement | null>(null);
  const hasScrolledRef = useRef(false);

  // Land the runner on the week they are actually in, not on week 1 of twelve.
  useEffect(() => {
    if (hasScrolledRef.current) return;
    const node = currentWeekRef.current;
    if (!node || typeof node.scrollIntoView !== 'function') return;
    hasScrolledRef.current = true;
    node.scrollIntoView({ block: 'center' });
  }, [plan]);

  const change = <K extends keyof CoachFormState>(field: K, value: CoachFormState[K]) => {
    setFormState((previous) => ({ ...previous, [field]: value }));
  };

  const useRaceSetup = () => {
    setFormState((previous) => ({
      ...previous,
      eventType: defaults.eventType,
      goalDate: defaults.goalDateIso,
      targetTime: formatTotalTime(defaults.targetTimeSeconds),
    }));
  };

  const generate = () => {
    const validation = validateFormState(formState);
    setErrors(validation.errors);
    if (!validation.input) return;
    try {
      setPlan(generateTrainingPlan(validation.input));
      setFormOpen(false);
    } catch (error) {
      setErrors([
        error instanceof Error
          ? error.message
          : 'Unable to generate a plan with these inputs.',
      ]);
    }
  };

  const formSummary = `${EVENT_LABELS[formState.eventType]} - ${formatShortDate(
    formState.goalDate,
  )} - ${formState.targetTime}`;

  return (
    <>
      <section className="card">
        <button
          type="button"
          className="plan-collapse-head"
          aria-expanded={formOpen}
          onClick={() => setFormOpen((open) => !open)}
        >
          <span className="plan-collapse-titles">
            <span className="card-title">Your goal and fitness</span>
            <span className="card-hint">{formSummary}</span>
          </span>
          <Icon
            name="chevronDown"
            size={20}
            className={formOpen ? 'plan-collapse-chev plan-collapse-chev-open' : 'plan-collapse-chev'}
          />
        </button>

        {formOpen && (
          <div className="plan-form">
            <label className="field">
              <span className="field-label">Goal event</span>
              <select
                className="input"
                value={formState.eventType}
                onChange={(event) => change('eventType', event.target.value as GoalEventType)}
              >
                {(Object.keys(EVENT_LABELS) as GoalEventType[]).map((value) => (
                  <option key={value} value={value}>
                    {EVENT_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>

            <div className="field-row">
              <label className="field">
                <span className="field-label">Goal date</span>
                <input
                  className="input input-num"
                  type="date"
                  value={formState.goalDate}
                  onChange={(event) => change('goalDate', event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Target time (H:MM:SS)</span>
                <input
                  className="input input-num"
                  type="text"
                  inputMode="numeric"
                  placeholder="1:50:00"
                  value={formState.targetTime}
                  onChange={(event) => change('targetTime', event.target.value)}
                />
              </label>
            </div>

            <div className="field-row">
              <label className="field">
                <span className="field-label">Weekly km now</span>
                <input
                  className="input input-num"
                  type="number"
                  min="0"
                  step="0.5"
                  value={formState.weeklyMileageKm}
                  onChange={(event) => change('weeklyMileageKm', event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Longest run (km)</span>
                <input
                  className="input input-num"
                  type="number"
                  min="0"
                  step="0.5"
                  value={formState.longRunKm}
                  onChange={(event) => change('longRunKm', event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Easy pace (M:SS)</span>
                <input
                  className="input input-num"
                  type="text"
                  placeholder="6:00"
                  value={formState.easyPace}
                  onChange={(event) => change('easyPace', event.target.value)}
                />
              </label>
            </div>

            {errors.length > 0 && (
              <div className="notice notice-danger">
                <Icon name="alert" size={18} className="notice-icon" />
                <div>
                  <p>Check the following:</p>
                  <ul className="plan-error-list">
                    {errors.map((error) => (
                      <li key={error}>{error}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="plan-form-actions">
              <button type="button" className="btn btn-primary btn-block" onClick={generate}>
                Generate plan
              </button>
              <button type="button" className="btn btn-ghost btn-block" onClick={useRaceSetup}>
                Use my race setup
              </button>
            </div>
          </div>
        )}
      </section>

      {plan ? (
        <>
          <section className="plan-section">
            <p className="section-label">
              <span>Plan summary</span>
              <span className="num">
                {EVENT_LABELS[plan.eventType]} &middot; {EVENT_DISTANCE_KM[plan.eventType]} km
              </span>
            </p>
            <div className="stat-grid">
              <Stat label="Target time" value={formatTotalTime(plan.targetTimeSeconds)} tone="accent" />
              <Stat label="Target pace" value={`${formatPace(plan.targetPaceMinPerKm)}/km`} tone="accent" />
              <Stat label="Easy pace" value={`${formatPace(plan.easyPaceMinPerKm)}/km`} />
              <Stat label="Weeks" value={String(plan.totalWeeks)} tone="plan" />
              <Stat label="Peak weekly" value={`${plan.peakWeeklyKm} km`} tone="plan" />
              <Stat label="Peak long run" value={`${plan.peakLongRunKm} km`} tone="plan" />
            </div>
          </section>

          <section className="plan-section">
            <p className="section-label">
              <span>Week by week</span>
              <span className="num">{plan.weeks.length} weeks</span>
            </p>
            <ol className="plan-weeks">
              {plan.weeks.map((week) => {
                const isCurrent = week.weekStart <= todayIso && todayIso <= week.weekEnd;
                const isRaceWeek =
                  week.weekStart <= defaults.raceDateIso &&
                  defaults.raceDateIso <= week.weekEnd;
                return (
                  <li
                    key={week.weekIndex}
                    ref={isCurrent ? currentWeekRef : null}
                    className={isCurrent ? 'card plan-week plan-week-current' : 'card plan-week'}
                  >
                    <div className="plan-week-head">
                      <div className="plan-week-titles">
                        <span className="plan-week-num">Week {week.weekIndex + 1}</span>
                        <span className="plan-week-dates num">
                          {formatWeekdayShortDate(week.weekStart)} &ndash;{' '}
                          {formatShortDate(week.weekEnd)}
                        </span>
                      </div>
                      <span
                        className={`plan-badge ${FOCUS_CLASS[week.focus] ?? 'plan-badge-build'}`}
                      >
                        {week.focus}
                      </span>
                    </div>

                    {(isCurrent || isRaceWeek) && (
                      <div className="plan-week-flags">
                        {isCurrent && <span className="plan-week-chip">This week</span>}
                        {isRaceWeek && (
                          <span className="plan-week-chip plan-week-chip-race">
                            <Icon name="flag" size={12} />
                            Race day
                          </span>
                        )}
                      </div>
                    )}

                    <div className="plan-week-figures">
                      <span className="plan-week-figure">
                        <span className="plan-week-figure-label">Total</span>
                        <span className="plan-week-figure-value num">
                          {week.totalKm.toFixed(1)} km
                        </span>
                      </span>
                      <span className="plan-week-figure">
                        <span className="plan-week-figure-label">Long run</span>
                        <span className="plan-week-figure-value num">
                          {week.longRunKm.toFixed(1)} km
                        </span>
                      </span>
                    </div>

                    <p className="plan-week-workout">{week.keyWorkout}</p>
                  </li>
                );
              })}
            </ol>
          </section>
        </>
      ) : (
        <section className="card">
          <div className="empty-state">
            <Icon name="calendar" size={34} className="empty-state-icon" />
            <p className="empty-state-title">No training plan yet</p>
            <p className="empty-state-text">
              Fill in your goal and current fitness above, then generate a week-by-week
              plan up to race day.
            </p>
          </div>
        </section>
      )}
    </>
  );
}
