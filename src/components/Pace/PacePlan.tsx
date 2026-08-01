import { useMemo } from 'react';

import Stat from '../ui/Stat.tsx';
import Stepper from '../ui/Stepper.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { clockAfter } from '../../utils/raceDates.ts';
import { formatRaceTimeShort, formatSignedDelta } from './paceFormat.ts';
import {
  buildTargetPresets,
  TARGET_MAX_SECONDS,
  TARGET_MIN_SECONDS,
  TARGET_STEP_SECONDS,
} from './targetPresets.ts';
import CadenceCard from './CadenceCard.tsx';
import FlatPaceCard from './FlatPaceCard.tsx';
import SplitsList from './SplitsList.tsx';
import StrategyPicker from './StrategyPicker.tsx';

/**
 * The plan itself: one target time, one strategy, and the splits they produce.
 *
 * The target stepper is the hero because it is the only number a runner changes
 * often, and every figure below it is downstream of that one tap.
 */
export default function PacePlan() {
  const {
    setup,
    setTargetTimeSeconds,
    planningDistanceKm,
    avgPaceMinPerKm,
    finishSeconds,
    hasRoute,
    routeName,
  } = useRace();

  const presets = useMemo(
    () => buildTargetPresets(planningDistanceKm, setup.targetTimeSeconds),
    [planningDistanceKm, setup.targetTimeSeconds],
  );

  const finishClock = clockAfter(setup.raceStartTime, finishSeconds);
  // The two diverge as soon as a single km is hand-edited; say so rather than
  // showing a target the plan no longer delivers.
  const targetDelta = finishSeconds - setup.targetTimeSeconds;

  return (
    <>
      <section className="card">
        <Stepper
          display={formatTotalTime(setup.targetTimeSeconds)}
          unit="target finish"
          onDecrement={() =>
            setTargetTimeSeconds(setup.targetTimeSeconds - TARGET_STEP_SECONDS)
          }
          onIncrement={() =>
            setTargetTimeSeconds(setup.targetTimeSeconds + TARGET_STEP_SECONDS)
          }
          decrementLabel={`${TARGET_STEP_SECONDS} seconds faster`}
          incrementLabel={`${TARGET_STEP_SECONDS} seconds slower`}
        />

        {presets.length > 0 && (
          <div className="chip-row pace-target-presets" role="group" aria-label="Finish time presets">
            {presets.map((seconds) => (
              <button
                key={seconds}
                type="button"
                className={`chip ${seconds === setup.targetTimeSeconds ? 'chip-active' : ''}`}
                aria-pressed={seconds === setup.targetTimeSeconds}
                onClick={() => setTargetTimeSeconds(seconds)}
                disabled={
                  seconds < TARGET_MIN_SECONDS || seconds > TARGET_MAX_SECONDS
                }
              >
                {formatRaceTimeShort(seconds)}
              </button>
            ))}
          </div>
        )}

        <p className="card-note pace-target-note">
          Each tap moves 15 seconds and rebuilds every split from your strategy.
        </p>
      </section>

      <div className="stat-grid">
        <Stat
          label="Avg pace"
          value={`${formatPace(avgPaceMinPerKm)}/km`}
          tone="accent"
        />
        <Stat
          label="Distance"
          value={`${planningDistanceKm.toFixed(2)} km`}
          sub={hasRoute ? routeName || 'Your route' : 'Half marathon default'}
        />
        <Stat
          label="Finish"
          value={formatTotalTime(finishSeconds)}
          sub={
            Math.round(targetDelta) === 0
              ? (finishClock ?? undefined)
              : `${formatSignedDelta(targetDelta)} vs target`
          }
        />
      </div>

      <StrategyPicker />
      {/* Before the splits, because those rows carry a bare "170 spm" that this
          card is what explains. */}
      <CadenceCard />
      <SplitsList />
      <FlatPaceCard />
    </>
  );
}
