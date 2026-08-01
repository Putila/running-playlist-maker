import { useTranslation } from 'react-i18next';

import Sheet from '../ui/Sheet.tsx';
import Stat from '../ui/Stat.tsx';
import Stepper from '../ui/Stepper.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { formatDecimal, formatInteger } from '../../utils/locale.ts';
import { formatElapsedClock, formatSignedDelta } from './paceFormat.ts';
import type { SplitRow } from './splitRows.ts';

/** Seconds per km moved by one tap. Finer than the target stepper on purpose. */
const PACE_STEP_SECONDS = 5;

/** Pace bounds, in minutes per km, either side of anything humanly runnable. */
const MIN_PACE_MIN_PER_KM = 2.5;
const MAX_PACE_MIN_PER_KM = 15;

interface SplitSheetProps {
  /** The split being edited, or null when the sheet is closed. */
  row: SplitRow | null;
  onClose: () => void;
}

/**
 * Adjust one kilometer without leaving the splits list.
 *
 * Editing a single km is the "hype song at the finish" move — deliberately
 * spending 10 seconds here to buy them back there — so the sheet keeps the
 * whole-race finish time on screen while the pace changes. Otherwise the runner
 * has no way to see what a local tweak costs globally.
 */
export default function SplitSheet({ row, onClose }: SplitSheetProps) {
  const { t } = useTranslation();
  const { setPaceForKm, regeneratePaces, finishSeconds, setup } = useRace();

  const title =
    row === null
      ? t('pace.split.titleFallback')
      : row.isPartial
        ? t('pace.split.titleFinal', {
            meters: formatInteger(row.segmentKm * 1000),
          })
        : t('pace.split.title', { marker: row.markerLabel });

  const nudge = (deltaSeconds: number) => {
    if (row === null) return;
    const next = row.paceMinPerKm + deltaSeconds / 60;
    if (next < MIN_PACE_MIN_PER_KM || next > MAX_PACE_MIN_PER_KM) return;
    setPaceForKm(row.kmIndex, next);
  };

  const targetDelta = finishSeconds - setup.targetTimeSeconds;

  return (
    <Sheet open={row !== null} title={title} onClose={onClose}>
      {row !== null && (
        <>
          <Stepper
            display={formatPace(row.paceMinPerKm)}
            unit={t('pace.split.paceUnit')}
            onDecrement={() => nudge(-PACE_STEP_SECONDS)}
            onIncrement={() => nudge(PACE_STEP_SECONDS)}
            decrementLabel={t('pace.stepper.paceFaster', {
              count: PACE_STEP_SECONDS,
            })}
            incrementLabel={t('pace.stepper.paceSlower', {
              count: PACE_STEP_SECONDS,
            })}
          />

          <div className="stat-grid">
            <Stat
              label={t('pace.stat.finish')}
              value={formatTotalTime(finishSeconds)}
              sub={
                Math.round(targetDelta) === 0
                  ? t('pace.stat.onTarget')
                  : t('pace.stat.vsTarget', {
                      delta: formatSignedDelta(targetDelta),
                    })
              }
              tone="accent"
            />
            <Stat
              label={t('pace.split.thisKm')}
              value={formatElapsedClock(row.segmentSeconds)}
              sub={`${formatDecimal(row.isPartial ? row.segmentKm : 1, 3)} km`}
            />
            <Stat
              label={t('pace.split.elapsedAt')}
              value={formatElapsedClock(row.cumulativeSeconds)}
              sub={`${row.markerLabel} km`}
            />
          </div>

          <p className="card-note">{t('pace.split.note')}</p>

          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={regeneratePaces}
          >
            {t('pace.split.reset')}
          </button>
        </>
      )}
    </Sheet>
  );
}
