import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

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
import { formatDecimal, formatInteger } from '../../utils/locale.ts';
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

/**
 * Validation failures travel as ids rather than sentences, so the same check can
 * be reported in whichever language the app is speaking.
 */
type CoachErrorId =
  | 'goalDateRequired'
  | 'targetTimeRequired'
  | 'weeklyKmRequired'
  | 'longRunRequired'
  | 'easyPaceRequired'
  | 'weeklyKmPositive'
  | 'longRunPositive'
  | 'longRunShare'
  | 'goalDateInvalid'
  | 'goalDateFuture'
  | 'targetTimeInvalid'
  | 'easyPaceInvalid'
  | 'generateFailed';

interface ValidationResult {
  input: CoachInput | null;
  errors: CoachErrorId[];
}

const ERROR_KEYS = {
  goalDateRequired: 'plan.errors.goalDateRequired',
  targetTimeRequired: 'plan.errors.targetTimeRequired',
  weeklyKmRequired: 'plan.errors.weeklyKmRequired',
  longRunRequired: 'plan.errors.longRunRequired',
  easyPaceRequired: 'plan.errors.easyPaceRequired',
  weeklyKmPositive: 'plan.errors.weeklyKmPositive',
  longRunPositive: 'plan.errors.longRunPositive',
  longRunShare: 'plan.errors.longRunShare',
  goalDateInvalid: 'plan.errors.goalDateInvalid',
  goalDateFuture: 'plan.errors.goalDateFuture',
  targetTimeInvalid: 'plan.errors.targetTimeInvalid',
  easyPaceInvalid: 'plan.errors.easyPaceInvalid',
  generateFailed: 'plan.errors.generateFailed',
} as const satisfies Record<CoachErrorId, string>;

const EVENT_KEYS = {
  '5k': 'plan.event.5k',
  '10k': 'plan.event.10k',
  half_marathon: 'plan.event.half_marathon',
  marathon: 'plan.event.marathon',
} as const satisfies Record<GoalEventType, string>;

type FocusLabelKey =
  | 'plan.focus.base'
  | 'plan.focus.build'
  | 'plan.focus.peak'
  | 'plan.focus.taper'
  | 'plan.focus.race';

/**
 * The badge for each phase id: its colour, so a glance down the weeks shows the
 * shape of the block, and the key that names it in the active language.
 */
const FOCUS_BADGE: Record<string, { className: string; labelKey: FocusLabelKey }> = {
  base: { className: 'plan-badge-base', labelKey: 'plan.focus.base' },
  build: { className: 'plan-badge-build', labelKey: 'plan.focus.build' },
  peak: { className: 'plan-badge-peak', labelKey: 'plan.focus.peak' },
  taper: { className: 'plan-badge-taper', labelKey: 'plan.focus.taper' },
  race: { className: 'plan-badge-race', labelKey: 'plan.focus.race' },
};

type WorkoutLabelKey =
  | 'plan.workout.easyStrides'
  | 'plan.workout.shortIntervals'
  | 'plan.workout.tempoIntervals'
  | 'plan.workout.tempoRun'
  | 'plan.workout.racePaceLongRun'
  | 'plan.workout.racePaceIntervals'
  | 'plan.workout.sharpeningStrides'
  | 'plan.workout.raceDay';

/** A week's key session id resolved to the key that names it. */
const WORKOUT_KEYS: Record<string, WorkoutLabelKey> = {
  easyStrides: 'plan.workout.easyStrides',
  shortIntervals: 'plan.workout.shortIntervals',
  tempoIntervals: 'plan.workout.tempoIntervals',
  tempoRun: 'plan.workout.tempoRun',
  racePaceLongRun: 'plan.workout.racePaceLongRun',
  racePaceIntervals: 'plan.workout.racePaceIntervals',
  sharpeningStrides: 'plan.workout.sharpeningStrides',
  raceDay: 'plan.workout.raceDay',
};

const STORAGE_KEY = 'coach_form';

/** Easy running sits roughly this far above goal pace for most runners. */
const EASY_PACE_OFFSET_MIN_PER_KM = 1.25;

/** Weekly volume and long run cannot be derived from a goal, so they start here. */
const DEFAULT_WEEKLY_KM = '25';
const DEFAULT_LONG_RUN_KM = '12';

/** One decimal only when there is one, so 35 km does not read '35.0 km'. */
function formatKmValue(km: number): string {
  return Number.isInteger(km) ? formatInteger(km) : formatDecimal(km, 1);
}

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
 * Validation is unchanged from the original desktop coach screen: same checks in
 * the same order, so a plan that generated before still generates. Only the
 * reporting changed, from English sentences to ids the view translates.
 */
function validateFormState(state: CoachFormState): ValidationResult {
  const errors: CoachErrorId[] = [];

  let weeklyMileageKm = Number(state.weeklyMileageKm);
  let longRunKm = Number(state.longRunKm);

  if (!state.goalDate) {
    errors.push('goalDateRequired');
  }
  if (!state.targetTime) {
    errors.push('targetTimeRequired');
  }
  if (!state.weeklyMileageKm) {
    errors.push('weeklyKmRequired');
  }
  if (!state.longRunKm) {
    errors.push('longRunRequired');
  }
  if (!state.easyPace) {
    errors.push('easyPaceRequired');
  }

  if (!Number.isFinite(weeklyMileageKm) || weeklyMileageKm <= 0) {
    errors.push('weeklyKmPositive');
    weeklyMileageKm = 0;
  }

  if (!Number.isFinite(longRunKm) || longRunKm <= 0) {
    errors.push('longRunPositive');
    longRunKm = 0;
  }

  if (weeklyMileageKm > 0 && longRunKm > weeklyMileageKm * 0.7) {
    errors.push('longRunShare');
  }

  if (state.goalDate) {
    const goalDate = parseLocalDate(state.goalDate);
    if (Number.isNaN(goalDate.getTime())) {
      errors.push('goalDateInvalid');
    } else {
      const today = new Date();
      const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      if (goalDate.getTime() <= todayStart.getTime()) {
        errors.push('goalDateFuture');
      }
    }
  }

  if (state.targetTime) {
    try {
      parseTime(state.targetTime);
    } catch {
      // The parser's own message is English and names the format twice; the id
      // carries the same information in whichever language is active.
      errors.push('targetTimeInvalid');
    }
  }

  if (state.easyPace) {
    try {
      parsePace(state.easyPace);
    } catch {
      errors.push('easyPaceInvalid');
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
  const { t } = useTranslation();
  const [formState, setFormState] = usePersistentState<CoachFormState>(
    STORAGE_KEY,
    initialFormState(defaults),
  );
  const [errors, setErrors] = useState<CoachErrorId[]>([]);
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
    } catch {
      setErrors(['generateFailed']);
    }
  };

  const formSummary = t('plan.training.formSummary', {
    event: t(EVENT_KEYS[formState.eventType]),
    date: formatShortDate(formState.goalDate),
    time: formState.targetTime,
  });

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
            <span className="card-title">{t('plan.training.formTitle')}</span>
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
              <span className="field-label">{t('plan.training.goalEvent')}</span>
              <select
                className="input"
                value={formState.eventType}
                onChange={(event) => change('eventType', event.target.value as GoalEventType)}
              >
                {(Object.keys(EVENT_KEYS) as GoalEventType[]).map((value) => (
                  <option key={value} value={value}>
                    {t(EVENT_KEYS[value])}
                  </option>
                ))}
              </select>
            </label>

            <div className="field-row">
              <label className="field">
                <span className="field-label">{t('plan.training.goalDate')}</span>
                <input
                  className="input input-num"
                  type="date"
                  value={formState.goalDate}
                  onChange={(event) => change('goalDate', event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">{t('plan.training.targetTimeField')}</span>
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
                <span className="field-label">{t('plan.training.weeklyKmField')}</span>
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
                <span className="field-label">{t('plan.training.longestRunField')}</span>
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
                <span className="field-label">{t('plan.training.easyPaceField')}</span>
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
                  <p>{t('plan.training.errorsTitle')}</p>
                  <ul className="plan-error-list">
                    {errors.map((error) => (
                      <li key={error}>{t(ERROR_KEYS[error])}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="plan-form-actions">
              <button type="button" className="btn btn-primary btn-block" onClick={generate}>
                {t('plan.training.generate')}
              </button>
              <button type="button" className="btn btn-ghost btn-block" onClick={useRaceSetup}>
                {t('plan.training.useRaceSetup')}
              </button>
            </div>
          </div>
        )}
      </section>

      {plan ? (
        <>
          <section className="plan-section">
            <p className="section-label">
              <span>{t('plan.training.summaryTitle')}</span>
              <span className="num">
                {t('plan.training.summaryEvent', {
                  event: t(EVENT_KEYS[plan.eventType]),
                  distance: formatKmValue(EVENT_DISTANCE_KM[plan.eventType]),
                })}
              </span>
            </p>
            <div className="stat-grid">
              <Stat
                label={t('plan.training.targetTime')}
                value={formatTotalTime(plan.targetTimeSeconds)}
                tone="accent"
              />
              <Stat
                label={t('plan.training.targetPace')}
                value={`${formatPace(plan.targetPaceMinPerKm)}/km`}
                tone="accent"
              />
              <Stat
                label={t('plan.training.easyPace')}
                value={`${formatPace(plan.easyPaceMinPerKm)}/km`}
              />
              <Stat
                label={t('plan.training.weeks')}
                value={formatInteger(plan.totalWeeks)}
                tone="plan"
              />
              <Stat
                label={t('plan.training.peakWeekly')}
                value={`${formatKmValue(plan.peakWeeklyKm)} km`}
                tone="plan"
              />
              <Stat
                label={t('plan.training.peakLongRun')}
                value={`${formatKmValue(plan.peakLongRunKm)} km`}
                tone="plan"
              />
            </div>
          </section>

          <section className="plan-section">
            <p className="section-label">
              <span>{t('plan.training.weekByWeek')}</span>
              <span className="num">
                {t('plan.training.weekCount', { count: plan.weeks.length })}
              </span>
            </p>
            <ol className="plan-weeks">
              {plan.weeks.map((week) => {
                const isCurrent = week.weekStart <= todayIso && todayIso <= week.weekEnd;
                const isRaceWeek =
                  week.weekStart <= defaults.raceDateIso &&
                  defaults.raceDateIso <= week.weekEnd;
                const badge = FOCUS_BADGE[week.focus] ?? FOCUS_BADGE.build;
                return (
                  <li
                    key={week.weekIndex}
                    ref={isCurrent ? currentWeekRef : null}
                    className={isCurrent ? 'card plan-week plan-week-current' : 'card plan-week'}
                  >
                    <div className="plan-week-head">
                      <div className="plan-week-titles">
                        <span className="plan-week-num">
                          {t('plan.training.weekNumber', { number: week.weekIndex + 1 })}
                        </span>
                        <span className="plan-week-dates num">
                          {formatWeekdayShortDate(week.weekStart)} &ndash;{' '}
                          {formatShortDate(week.weekEnd)}
                        </span>
                      </div>
                      <span className={`plan-badge ${badge.className}`}>
                        {t(badge.labelKey)}
                      </span>
                    </div>

                    {(isCurrent || isRaceWeek) && (
                      <div className="plan-week-flags">
                        {isCurrent && (
                          <span className="plan-week-chip">{t('plan.training.thisWeek')}</span>
                        )}
                        {isRaceWeek && (
                          <span className="plan-week-chip plan-week-chip-race">
                            <Icon name="flag" size={12} />
                            {t('plan.raceDay')}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="plan-week-figures">
                      <span className="plan-week-figure">
                        <span className="plan-week-figure-label">
                          {t('plan.training.total')}
                        </span>
                        <span className="plan-week-figure-value num">
                          {formatDecimal(week.totalKm, 1)} km
                        </span>
                      </span>
                      <span className="plan-week-figure">
                        <span className="plan-week-figure-label">
                          {t('plan.training.longRun')}
                        </span>
                        <span className="plan-week-figure-value num">
                          {formatDecimal(week.longRunKm, 1)} km
                        </span>
                      </span>
                    </div>

                    <p className="plan-week-workout">
                      {t(WORKOUT_KEYS[week.keyWorkout] ?? 'plan.workout.easyStrides')}
                    </p>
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
            <p className="empty-state-title">{t('plan.training.emptyTitle')}</p>
            <p className="empty-state-text">{t('plan.training.emptyText')}</p>
          </div>
        </section>
      )}
    </>
  );
}
