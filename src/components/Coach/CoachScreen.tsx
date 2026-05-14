import { useMemo, useState } from 'react';
import { formatPace, formatTotalTime, parsePace, parseTime } from '../../utils/pace.ts';
import { generateTrainingPlan } from '../../utils/coach.ts';
import type { CoachInput, GoalEventType, TrainingPlan } from '../../types/index.ts';
import { useStorage } from '../../hooks/useStorage.ts';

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

const EVENT_DISTANCE_KM: Record<GoalEventType, number> = {
  '5k': 5,
  '10k': 10,
  half_marathon: 21.1,
  marathon: 42.2,
};

const STORAGE_KEY = 'rpm_pref_coach_plan';

function toIsoDateString(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function getDefaultFormState(): CoachFormState {
  const today = new Date();
  const goalDate = toIsoDateString(addDays(today, 12 * 7));
  return {
    eventType: 'half_marathon',
    goalDate,
    targetTime: '1:55:00',
    weeklyMileageKm: '25',
    longRunKm: '12',
    easyPace: '6:00',
  };
}

function readStoredFormState(): CoachFormState | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CoachFormState;
    if (
      parsed &&
      typeof parsed.goalDate === 'string' &&
      typeof parsed.targetTime === 'string' &&
      typeof parsed.weeklyMileageKm === 'string' &&
      typeof parsed.longRunKm === 'string' &&
      typeof parsed.easyPace === 'string'
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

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

export default function CoachScreen() {
  const storage = useStorage();
  const storedState = useMemo(() => readStoredFormState() ?? getDefaultFormState(), []);
  const [formState, setFormState] = useState<CoachFormState>(storedState);
  const [errors, setErrors] = useState<string[]>([]);
  const [plan, setPlan] = useState<TrainingPlan | null>(() => {
    const validation = validateFormState(storedState);
    if (!validation.input) return null;
    try {
      return generateTrainingPlan(validation.input);
    } catch {
      return null;
    }
  });

  const handleChange = (field: keyof CoachFormState, value: string) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleGeneratePlan = () => {
    const validation = validateFormState(formState);
    setErrors(validation.errors);
    if (!validation.input) return;
    try {
      const nextPlan = generateTrainingPlan(validation.input);
      setPlan(nextPlan);
      storage.setPreference('coach_plan', JSON.stringify(formState)).catch(() => undefined);
    } catch (error) {
      setErrors([
        error instanceof Error ? error.message : 'Unable to generate a plan with these inputs.',
      ]);
    }
  };

  return (
    <div className="coach-screen">
      <div className="coach-hero">
        <h2 className="coach-title">Running Coach</h2>
        <p className="coach-subtitle">
          Build a training plan from your goal race and current fitness.
        </p>
      </div>

      <div className="coach-layout">
        <section className="coach-panel coach-panel-form">
          <h3>Your goal</h3>
          <div className="coach-form-grid">
            <label className="coach-field">
              <span>Goal event</span>
              <select
                className="coach-input"
                value={formState.eventType}
                onChange={(e) => handleChange('eventType', e.target.value as GoalEventType)}
              >
                {Object.entries(EVENT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="coach-field">
              <span>Goal date</span>
              <input
                className="coach-input"
                type="date"
                value={formState.goalDate}
                onChange={(e) => handleChange('goalDate', e.target.value)}
              />
            </label>
            <label className="coach-field">
              <span>Target time (H:MM:SS)</span>
              <input
                className="coach-input coach-input-mono"
                type="text"
                value={formState.targetTime}
                onChange={(e) => handleChange('targetTime', e.target.value)}
                placeholder="1:50:00"
              />
            </label>
          </div>

          <h3>Current fitness</h3>
          <div className="coach-form-grid">
            <label className="coach-field">
              <span>Weekly mileage (km)</span>
              <input
                className="coach-input"
                type="number"
                min="0"
                step="0.5"
                value={formState.weeklyMileageKm}
                onChange={(e) => handleChange('weeklyMileageKm', e.target.value)}
              />
            </label>
            <label className="coach-field">
              <span>Longest run (km)</span>
              <input
                className="coach-input"
                type="number"
                min="0"
                step="0.5"
                value={formState.longRunKm}
                onChange={(e) => handleChange('longRunKm', e.target.value)}
              />
            </label>
            <label className="coach-field">
              <span>Easy pace (M:SS per km)</span>
              <input
                className="coach-input coach-input-mono"
                type="text"
                value={formState.easyPace}
                onChange={(e) => handleChange('easyPace', e.target.value)}
                placeholder="6:00"
              />
            </label>
          </div>

          <div className="coach-actions">
            <button className="btn-primary" onClick={handleGeneratePlan}>
              Generate plan
            </button>
          </div>

          {errors.length > 0 && (
            <div className="coach-errors">
              <p>Check the following:</p>
              <ul>
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="coach-panel coach-panel-plan">
          {plan ? (
            <>
              <div className="coach-summary">
                <div>
                  <h4>Plan summary</h4>
                  <p className="coach-summary-title">
                    {EVENT_LABELS[plan.eventType]} &middot;{' '}
                    {EVENT_DISTANCE_KM[plan.eventType]} km on{' '}
                    {parseLocalDate(plan.goalDate).toLocaleDateString()}
                  </p>
                </div>
                <div className="coach-summary-grid">
                  <div>
                    <span>Target time</span>
                    <strong>{formatTotalTime(plan.targetTimeSeconds)}</strong>
                  </div>
                  <div>
                    <span>Target pace</span>
                    <strong>{formatPace(plan.targetPaceMinPerKm)}/km</strong>
                  </div>
                  <div>
                    <span>Easy pace</span>
                    <strong>{formatPace(plan.easyPaceMinPerKm)}/km</strong>
                  </div>
                  <div>
                    <span>Plan length</span>
                    <strong>{plan.totalWeeks} weeks</strong>
                  </div>
                  <div>
                    <span>Peak weekly</span>
                    <strong>{plan.peakWeeklyKm} km</strong>
                  </div>
                  <div>
                    <span>Peak long run</span>
                    <strong>{plan.peakLongRunKm} km</strong>
                  </div>
                </div>
              </div>

              <div className="coach-plan-table-wrapper">
                <table className="coach-plan-table">
                  <thead>
                    <tr>
                      <th>Week</th>
                      <th>Dates</th>
                      <th>Focus</th>
                      <th>Total km</th>
                      <th>Long run</th>
                      <th>Key workout</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.weeks.map((week) => (
                      <tr key={week.weekIndex}>
                        <td>{week.weekIndex + 1}</td>
                        <td>
                          {parseLocalDate(week.weekStart).toLocaleDateString()} –{' '}
                          {parseLocalDate(week.weekEnd).toLocaleDateString()}
                        </td>
                        <td>{week.focus}</td>
                        <td>{week.totalKm.toFixed(1)}</td>
                        <td>{week.longRunKm.toFixed(1)}</td>
                        <td>{week.keyWorkout}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="coach-empty">
              <h4>No plan yet</h4>
              <p>Fill in your goal and current fitness to generate a training plan.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
