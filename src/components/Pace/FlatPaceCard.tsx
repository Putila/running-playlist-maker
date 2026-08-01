import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import Stepper from '../ui/Stepper.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { timeForPace } from '../../utils/paceCompare.ts';

/** Seconds per km moved by one tap. */
const PACE_STEP_SECONDS = 5;

const MIN_PACE_MIN_PER_KM = 2.5;
const MAX_PACE_MIN_PER_KM = 15;

/**
 * Flatten the whole plan to one pace.
 *
 * Runners who train by pace think "I can hold 5:20", not "I want 1:52:30", and
 * this is the only control on the screen that starts from that end. The
 * displayed pace falls back to the plan's current average whenever it has not
 * been nudged, so it can never drift out of date behind a changed target.
 */
export default function FlatPaceCard() {
  const { t } = useTranslation();
  const { avgPaceMinPerKm, setAllPaces, planningDistanceKm, paces } = useRace();
  const [nudgedPace, setNudgedPace] = useState<number | null>(null);

  const pace = nudgedPace ?? avgPaceMinPerKm;
  const finishSeconds = timeForPace(planningDistanceKm, pace);

  const nudge = (deltaSeconds: number) => {
    const next = pace + deltaSeconds / 60;
    if (next < MIN_PACE_MIN_PER_KM || next > MAX_PACE_MIN_PER_KM) return;
    setNudgedPace(next);
  };

  const apply = () => {
    setAllPaces(pace);
    // Every km now sits on this pace, so the average takes over the display.
    setNudgedPace(null);
  };

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">{t('pace.flat.title')}</h2>
      </div>

      <Stepper
        display={formatPace(pace)}
        unit={t('pace.flat.unit')}
        onDecrement={() => nudge(-PACE_STEP_SECONDS)}
        onIncrement={() => nudge(PACE_STEP_SECONDS)}
        decrementLabel={t('pace.stepper.paceFaster', {
          count: PACE_STEP_SECONDS,
        })}
        incrementLabel={t('pace.stepper.paceSlower', {
          count: PACE_STEP_SECONDS,
        })}
      />

      <p className="pace-flat-preview num">
        {t('pace.flat.preview', {
          km: paces.length,
          pace: formatPace(pace),
          time: formatTotalTime(finishSeconds),
        })}
      </p>

      <button type="button" className="btn btn-primary btn-block" onClick={apply}>
        {t('pace.flat.apply')}
      </button>

      <p className="card-note pace-flat-note">{t('pace.flat.note')}</p>
    </section>
  );
}
