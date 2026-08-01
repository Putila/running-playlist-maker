import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import {
  buildSplitDeltas,
  type ScenarioComparison,
} from '../../utils/paceCompare.ts';
import { formatDecimal } from '../../utils/locale.ts';
import { formatMinutesSeconds } from '../../utils/raceDates.ts';
import { formatSignedDelta } from './paceFormat.ts';

/**
 * The chart's coordinate space. It is deliberately much wider and taller than
 * the rendered box: the SVG stretches to fit with preserveAspectRatio="none",
 * and every stroke opts out of that scaling, which is what lets the chart be
 * fluid in width and fixed in height without distorting a single line.
 */
const VIEW_WIDTH = 1000;
const VIEW_HEIGHT = 200;
const MID_Y = VIEW_HEIGHT / 2;

/** Smallest half-range the y axis will show, in seconds. */
const MIN_SCALE_SECONDS = 30;

/** The y axis snaps to a multiple of this, so the edge label stays readable. */
const SCALE_STEP_SECONDS = 30;

interface DivergenceChartProps {
  comparison: ScenarioComparison;
  totalDistanceKm: number;
}

/**
 * How far ahead of or behind the Goal each scenario runs, kilometer by km.
 *
 * Two finish times a runner can compare in their head; two *races* they cannot.
 * This is the view that shows a Safe start is two minutes down at halfway and
 * still gets there, which is the argument the comparison is really making.
 * Behind reads downwards, matching every race tracker they have ever seen.
 */
export default function DivergenceChart({
  comparison,
  totalDistanceKm,
}: DivergenceChartProps) {
  const { t } = useTranslation();
  const { results, deltasVsBaseline } = comparison;

  const series = useMemo(() => {
    if (results.length < 2) return [];
    return results.slice(1).map((result) => ({
      scenario: result.scenario,
      deltas: buildSplitDeltas(results[0], result),
    }));
  }, [results]);

  const scaleSeconds = useMemo(() => {
    let maxAbs = 0;
    for (const entry of series) {
      for (const delta of entry.deltas) {
        maxAbs = Math.max(maxAbs, Math.abs(delta.cumulativeDeltaSeconds));
      }
    }
    return Math.max(
      MIN_SCALE_SECONDS,
      Math.ceil(maxAbs / SCALE_STEP_SECONDS) * SCALE_STEP_SECONDS,
    );
  }, [series]);

  const hasData = series.some((entry) => entry.deltas.length > 0);

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">{t('pace.diverge.title')}</h2>
        <span className="card-hint num">
          {t('pace.diverge.scale', {
            time: formatMinutesSeconds(scaleSeconds),
          })}
        </span>
      </div>

      {hasData ? (
        <>
          <div className="pace-diverge">
            <span className="pace-diverge-edge pace-diverge-edge-top">
              {t('pace.diverge.ahead')}
            </span>
            <span className="pace-diverge-edge pace-diverge-edge-bottom">
              {t('pace.diverge.behind')}
            </span>
            <svg
              className="pace-diverge-svg"
              viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={t('pace.diverge.chartLabel')}
            >
              <line
                className="pace-diverge-zero"
                x1={0}
                y1={MID_Y}
                x2={VIEW_WIDTH}
                y2={MID_Y}
                vectorEffect="non-scaling-stroke"
              />
              {series.map((entry) => {
                if (entry.deltas.length === 0) return null;
                const points = [`0,${MID_Y}`];
                entry.deltas.forEach((delta, index) => {
                  const x = ((index + 1) / entry.deltas.length) * VIEW_WIDTH;
                  const raw =
                    MID_Y + (delta.cumulativeDeltaSeconds / scaleSeconds) * MID_Y;
                  const y = Math.max(0, Math.min(VIEW_HEIGHT, raw));
                  points.push(`${x},${y}`);
                });
                return (
                  <polyline
                    key={entry.scenario.id}
                    className="pace-diverge-line"
                    points={points.join(' ')}
                    stroke={entry.scenario.color}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
            </svg>
          </div>

          <div className="pace-diverge-axis num">
            <span>0 km</span>
            <span>{formatDecimal(totalDistanceKm, 1)} km</span>
          </div>

          <ul className="pace-legend">
            {results.map((result, index) => (
              <li className="pace-legend-item" key={result.scenario.id}>
                <span
                  className="pace-legend-swatch"
                  style={{ background: result.scenario.color }}
                />
                {result.scenario.label}
                <span className="pace-legend-delta num">
                  {index === 0
                    ? t('pace.diverge.zeroLine')
                    : formatSignedDelta(deltasVsBaseline[index])}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="card-note">{t('pace.diverge.empty')}</p>
      )}
    </section>
  );
}
