import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useRace } from '../../state/RaceStore.tsx';
import { formatPace } from '../../utils/pace.ts';
import { formatInteger } from '../../utils/locale.ts';
import { formatElapsedClock } from './paceFormat.ts';
import { buildSplitRows, type SplitRow } from './splitRows.ts';
import SplitSheet from './SplitSheet.tsx';

/** Shortest bar drawn, as a percentage, so the slowest km is still visible. */
const MIN_BAR_PERCENT = 18;

/** Bar length used when every kilometer shares one pace and there is no range. */
const FLAT_BAR_PERCENT = 58;

/**
 * Half a second per km. Below this a kilometer counts as on-pace rather than
 * fast, which stops an even split rendering as 22 rows of "faster than average".
 */
const FAST_TOLERANCE_MIN_PER_KM = 0.5 / 60;

/**
 * Every kilometer of the plan, as a bar chart you can read down a phone screen.
 *
 * The bar is the point: a column of numbers hides the shape of a race, whereas
 * lengthening bars and a shift to the "faster than average" colour make a
 * negative split obvious without reading a single figure. Rows are buttons
 * because per-km editing has to work with a thumb — there is no drag handle and
 * no table cell to click into.
 */
export default function SplitsList() {
  const { t } = useTranslation();
  const {
    paces,
    planningDistanceKm,
    timeTable,
    avgPaceMinPerKm,
    cadenceTargetForPace,
  } = useRace();
  const [editingKmIndex, setEditingKmIndex] = useState<number | null>(null);

  const rows = useMemo(
    () => buildSplitRows(paces, planningDistanceKm, timeTable),
    [paces, planningDistanceKm, timeTable],
  );

  const { fastest, slowest } = useMemo(() => {
    if (rows.length === 0) return { fastest: 0, slowest: 0 };
    const values = rows.map((row) => row.paceMinPerKm);
    return { fastest: Math.min(...values), slowest: Math.max(...values) };
  }, [rows]);

  const editingRow: SplitRow | null =
    rows.find((row) => row.kmIndex === editingKmIndex) ?? null;

  const range = slowest - fastest;

  // Only worth a line per row when the plan varies: on an even split every
  // kilometre would print the same number 22 times, which is noise. The cadence
  // card below states the single figure in that case.
  const showStepsPerMinute = range > FAST_TOLERANCE_MIN_PER_KM;

  if (rows.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <p className="empty-state-title">{t('pace.splits.emptyTitle')}</p>
          <p className="empty-state-text">{t('pace.splits.emptyText')}</p>
        </div>
      </section>
    );
  }

  return (
    <section className="card card-flush">
      <div className="pace-splits-head">
        <h2 className="card-title">{t('pace.splits.title')}</h2>
        <span className="card-hint">{t('pace.splits.hint')}</span>
      </div>

      <div className="pace-splits-columns" aria-hidden="true">
        <span>{t('pace.splits.columnKm')}</span>
        <span />
        <span>{t('pace.splits.columnPace')}</span>
        <span>{t('pace.splits.columnElapsed')}</span>
      </div>

      <ul className="pace-splits">
        {rows.map((row) => {
          // A longer bar is a faster kilometer, matching the strategy sparkline.
          const fraction = range > 0 ? (slowest - row.paceMinPerKm) / range : null;
          const barPercent =
            fraction === null
              ? FLAT_BAR_PERCENT
              : MIN_BAR_PERCENT + fraction * (100 - MIN_BAR_PERCENT);
          const isFast =
            row.paceMinPerKm < avgPaceMinPerKm - FAST_TOLERANCE_MIN_PER_KM;

          return (
            <li key={row.kmIndex}>
              <button
                type="button"
                className="pace-split"
                onClick={() => setEditingKmIndex(row.kmIndex)}
                aria-label={t('pace.splits.rowLabel', {
                  marker: row.markerLabel,
                  pace: formatPace(row.paceMinPerKm),
                })}
              >
                <span className="pace-split-km num">
                  {row.markerLabel}
                  {row.isPartial && (
                    <span className="pace-split-partial num">
                      {formatInteger(row.segmentKm * 1000)} m
                    </span>
                  )}
                </span>
                <span className="pace-split-track">
                  <span
                    className={`pace-split-bar ${isFast ? 'pace-split-bar-fast' : ''}`}
                    style={{ width: `${barPercent}%` }}
                  />
                </span>
                <span className="pace-split-pace num">
                  {formatPace(row.paceMinPerKm)}
                  {showStepsPerMinute && (
                    <span className="pace-split-spm">
                      {cadenceTargetForPace(row.paceMinPerKm).stepsPerMinute}{' '}
                      {t('common.spm')}
                    </span>
                  )}
                </span>
                <span className="pace-split-time num">
                  {formatElapsedClock(row.cumulativeSeconds)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <SplitSheet row={editingRow} onClose={() => setEditingKmIndex(null)} />
    </section>
  );
}
