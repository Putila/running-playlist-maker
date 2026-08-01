import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useRace } from '../../state/RaceStore.tsx';
import { formatDecimal } from '../../utils/locale.ts';
import { buildPaceBand } from '../../utils/paceCompare.ts';

/**
 * The pace-to-finish-time lookup a runner writes on their arm.
 *
 * "What does 5:20/km actually get me" is the question the target stepper cannot
 * answer, because it works the other way round. The band is centred on the
 * current plan so the highlighted row is the runner's own pace, with the
 * neighbouring rows showing the cost of drifting five seconds either way.
 */
export default function PaceBand() {
  const { t } = useTranslation();
  const { planningDistanceKm, avgPaceMinPerKm } = useRace();

  const band = useMemo(
    () => buildPaceBand(planningDistanceKm, avgPaceMinPerKm),
    [planningDistanceKm, avgPaceMinPerKm],
  );

  const activeIndex = useMemo(() => {
    let best = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    band.forEach((row, index) => {
      const distance = Math.abs(row.paceMinPerKm - avgPaceMinPerKm);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    return best;
  }, [band, avgPaceMinPerKm]);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLLIElement>(null);

  // Centre the runner's own row. scrollTop is set directly rather than using
  // scrollIntoView, which would also scroll the whole screen behind it.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const row = activeRef.current;
    if (!scroller || !row) return;
    scroller.scrollTop =
      row.offsetTop - scroller.clientHeight / 2 + row.clientHeight / 2;
  }, [activeIndex]);

  if (band.length === 0) return null;

  return (
    <section className="card card-flush">
      <div className="pace-band-head">
        <h2 className="card-title">{t('pace.band.title')}</h2>
        <span className="card-hint num">
          {t('pace.band.over', {
            distance: formatDecimal(planningDistanceKm, 2),
          })}
        </span>
      </div>

      <div className="pace-band-scroller" ref={scrollerRef}>
        <ul className="pace-band">
          {band.map((row, index) => {
            const active = index === activeIndex;
            return (
              <li
                key={row.paceLabel}
                ref={active ? activeRef : undefined}
                className={`pace-band-row ${active ? 'pace-band-row-active' : ''}`}
              >
                <span className="pace-band-pace num">
                  {row.paceLabel}
                  <span className="pace-band-unit">/km</span>
                </span>
                <span className="pace-band-tag">
                  {active && t('pace.band.yourPlan')}
                </span>
                <span className="pace-band-finish num">{row.finishLabel}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
