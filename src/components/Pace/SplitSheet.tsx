import Sheet from '../ui/Sheet.tsx';
import Stat from '../ui/Stat.tsx';
import Stepper from '../ui/Stepper.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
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
  const { setPaceForKm, regeneratePaces, finishSeconds, setup } = useRace();

  const title =
    row === null
      ? 'Kilometer'
      : row.isPartial
        ? `Final ${Math.round(row.segmentKm * 1000)} m`
        : `Kilometer ${row.markerLabel}`;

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
            unit="pace per km"
            onDecrement={() => nudge(-PACE_STEP_SECONDS)}
            onIncrement={() => nudge(PACE_STEP_SECONDS)}
            decrementLabel={`${PACE_STEP_SECONDS} seconds per km faster`}
            incrementLabel={`${PACE_STEP_SECONDS} seconds per km slower`}
          />

          <div className="stat-grid">
            <Stat
              label="Finish"
              value={formatTotalTime(finishSeconds)}
              sub={
                Math.round(targetDelta) === 0
                  ? 'on target'
                  : `${formatSignedDelta(targetDelta)} vs target`
              }
              tone="accent"
            />
            <Stat
              label="This km"
              value={formatElapsedClock(row.segmentSeconds)}
              sub={row.isPartial ? `${row.segmentKm.toFixed(3)} km` : '1.000 km'}
            />
            <Stat
              label="Elapsed at"
              value={formatElapsedClock(row.cumulativeSeconds)}
              sub={`${row.markerLabel} km`}
            />
          </div>

          <p className="card-note">
            Slowing one kilometer moves the finish time rather than stealing the
            seconds back somewhere else. Reset rebuilds every split from your
            chosen strategy.
          </p>

          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={regeneratePaces}
          >
            Reset to strategy
          </button>
        </>
      )}
    </Sheet>
  );
}
