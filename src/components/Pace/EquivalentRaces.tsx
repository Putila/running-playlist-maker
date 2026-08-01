import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { formatDecimal } from '../../utils/locale.ts';
import {
  predictEquivalentTimes,
  type EquivalentRace,
} from '../../utils/paceCompare.ts';

/** How close, in km, a row must sit to the planned route to count as it. */
const SAME_RACE_TOLERANCE_KM = 0.05;

/**
 * The standard distances, matched by kilometres rather than by the English label
 * `predictEquivalentTimes` attaches, so the names can be translated without the
 * prediction maths having to know which language is on screen.
 */
const STANDARD_RACE_KEYS = [
  { distanceKm: 5, key: 'pace.equivalent.race5k' },
  { distanceKm: 10, key: 'pace.equivalent.race10k' },
  { distanceKm: 21.0975, key: 'pace.equivalent.half' },
  { distanceKm: 42.195, key: 'pace.equivalent.marathon' },
] as const;

/**
 * Decimals worth showing for an arbitrary distance: none for a round number,
 * one for a 12.5, two otherwise. Keeps "10 km" from reading as "10.00 km".
 */
function distanceDecimals(distanceKm: number): number {
  const hundredths = Math.round(distanceKm * 100);
  if (hundredths % 100 === 0) return 0;
  return hundredths % 10 === 0 ? 1 : 2;
}

/**
 * What this fitness is worth at other distances.
 *
 * Useful as a sanity check on a target: a half-marathon goal that implies a 5K
 * the runner has never run is a goal worth revisiting. Framed as predictions
 * rather than plans, because Riegel says nothing about whether the training
 * behind them happened.
 */
export default function EquivalentRaces() {
  const { t } = useTranslation();
  const { planningDistanceKm, finishSeconds } = useRace();

  const rows = useMemo(
    () => predictEquivalentTimes(planningDistanceKm, finishSeconds),
    [planningDistanceKm, finishSeconds],
  );

  if (rows.length === 0) return null;

  const labelFor = (row: EquivalentRace): string => {
    const standard = STANDARD_RACE_KEYS.find(
      (entry) =>
        Math.abs(entry.distanceKm - row.distanceKm) <= SAME_RACE_TOLERANCE_KM,
    );
    if (standard) return t(standard.key);
    return t('pace.equivalent.distanceKm', {
      distance: formatDecimal(row.distanceKm, distanceDecimals(row.distanceKm)),
    });
  };

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">{t('pace.equivalent.title')}</h2>
      </div>

      <div className="pace-table-scroll">
        <table className="pace-table">
          <thead>
            <tr>
              <th scope="col">{t('pace.equivalent.columnDistance')}</th>
              <th scope="col">{t('pace.equivalent.columnTime')}</th>
              <th scope="col">{t('pace.equivalent.columnPace')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isPlanned =
                Math.abs(row.distanceKm - planningDistanceKm) <=
                SAME_RACE_TOLERANCE_KM;
              return (
                <tr
                  key={row.label}
                  className={isPlanned ? 'pace-table-row-active' : ''}
                >
                  <th scope="row">
                    {labelFor(row)}
                    {isPlanned && (
                      <span className="pace-table-tag">
                        {t('pace.equivalent.yourRace')}
                      </span>
                    )}
                  </th>
                  <td className="num">{formatTotalTime(row.timeSeconds)}</td>
                  <td className="num">{formatPace(row.paceMinPerKm)}/km</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="card-note pace-table-note">{t('pace.equivalent.note')}</p>
    </section>
  );
}
