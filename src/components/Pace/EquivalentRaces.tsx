import { useMemo } from 'react';

import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { predictEquivalentTimes } from '../../utils/paceCompare.ts';

/** How close, in km, a row must sit to the planned route to count as it. */
const SAME_RACE_TOLERANCE_KM = 0.05;

/**
 * What this fitness is worth at other distances.
 *
 * Useful as a sanity check on a target: a half-marathon goal that implies a 5K
 * the runner has never run is a goal worth revisiting. Framed as predictions
 * rather than plans, because Riegel says nothing about whether the training
 * behind them happened.
 */
export default function EquivalentRaces() {
  const { planningDistanceKm, finishSeconds } = useRace();

  const rows = useMemo(
    () => predictEquivalentTimes(planningDistanceKm, finishSeconds),
    [planningDistanceKm, finishSeconds],
  );

  if (rows.length === 0) return null;

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">Equivalent races</h2>
      </div>

      <div className="pace-table-scroll">
        <table className="pace-table">
          <thead>
            <tr>
              <th scope="col">Distance</th>
              <th scope="col">Time</th>
              <th scope="col">Pace</th>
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
                    {row.label}
                    {isPlanned && (
                      <span className="pace-table-tag">your race</span>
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

      <p className="card-note pace-table-note">
        Riegel-formula estimates from the same fitness on a similar course, not
        goals in themselves.
      </p>
    </section>
  );
}
