import { useMemo, useState, type CSSProperties } from 'react';

import Icon from '../ui/Icon.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { compareScenarios, type PaceScenario } from '../../utils/paceCompare.ts';
import { formatSignedDelta } from './paceFormat.ts';
import { clampTargetSeconds, TARGET_STEP_SECONDS } from './targetPresets.ts';
import DivergenceChart from './DivergenceChart.tsx';
import EquivalentRaces from './EquivalentRaces.tsx';
import PaceBand from './PaceBand.tsx';

/** Custom properties are not in CSSProperties, so they are declared per use. */
type ScenarioStyle = CSSProperties & { '--pace-scenario-color'?: string };

interface ScenarioSeed {
  id: string;
  label: string;
  /** Seconds either side of the runner's current target. */
  offsetSeconds: number;
  /**
   * A design token reference rather than a hex value. `PaceScenario.color` is
   * only ever handed to a `stroke` or `background`, so a var() survives the trip
   * and the chart keeps working in light mode.
   */
  color: string;
}

/** Five minutes: enough to change the race, close enough to be the same day. */
const SCENARIO_SPREAD_SECONDS = 300;

/**
 * Goal is first because `compareScenarios` measures every delta against
 * `results[0]`. Reordering this array silently reparents the whole comparison.
 */
const SCENARIO_SEEDS: ScenarioSeed[] = [
  { id: 'goal', label: 'Goal', offsetSeconds: 0, color: 'var(--accent)' },
  {
    id: 'safe',
    label: 'Safe',
    offsetSeconds: SCENARIO_SPREAD_SECONDS,
    color: 'var(--water)',
  },
  {
    id: 'stretch',
    label: 'Stretch',
    offsetSeconds: -SCENARIO_SPREAD_SECONDS,
    color: 'var(--plan)',
  },
];

/**
 * Three finish times, side by side, and what each one costs per kilometer.
 *
 * Scenarios are held as offsets from the stored target rather than as absolute
 * times, so committing one with "Use this as my plan" re-centres the ladder
 * around the new goal instead of leaving two stale alternatives behind.
 */
export default function PaceCompare() {
  const {
    setup,
    setTargetTimeSeconds,
    planningDistanceKm,
    elevationsPerKm,
  } = useRace();

  const [offsets, setOffsets] = useState<number[]>(() =>
    SCENARIO_SEEDS.map((seed) => seed.offsetSeconds),
  );

  const scenarios = useMemo<PaceScenario[]>(
    () =>
      SCENARIO_SEEDS.map((seed, index) => ({
        id: seed.id,
        label: seed.label,
        targetTimeSeconds: clampTargetSeconds(
          setup.targetTimeSeconds + offsets[index],
        ),
        strategyId: setup.strategyId,
        color: seed.color,
      })),
    [setup.targetTimeSeconds, setup.strategyId, offsets],
  );

  const comparison = useMemo(
    () => compareScenarios(scenarios, planningDistanceKm, elevationsPerKm),
    [scenarios, planningDistanceKm, elevationsPerKm],
  );

  /**
   * Nudge one scenario. The offset is rebuilt from the clamped absolute time so
   * it cannot run away past the clamp and leave the buttons feeling dead.
   */
  const nudge = (index: number, deltaSeconds: number) => {
    setOffsets((previous) =>
      previous.map((offset, i) => {
        if (i !== index) return offset;
        const clamped = clampTargetSeconds(
          setup.targetTimeSeconds + offset + deltaSeconds,
        );
        return clamped - setup.targetTimeSeconds;
      }),
    );
  };

  return (
    <>
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Scenarios</h2>
          <span className="card-hint">Deltas vs Goal</span>
        </div>

        <ul className="pace-scenarios">
          {comparison.results.map((result, index) => {
            const { scenario } = result;
            const isFastest = comparison.fastestIndex === index;
            const isCurrentPlan =
              scenario.targetTimeSeconds === setup.targetTimeSeconds;
            const style: ScenarioStyle = {
              '--pace-scenario-color': scenario.color,
            };

            return (
              <li
                key={scenario.id}
                className={`pace-scenario ${isFastest ? 'pace-scenario-fastest' : ''}`}
                style={style}
              >
                <div className="pace-scenario-head">
                  <span className="pace-scenario-label">
                    <span className="pace-scenario-dot" />
                    {scenario.label}
                  </span>
                  {isFastest && (
                    <span className="pace-scenario-badge">fastest</span>
                  )}
                </div>

                <div className="pace-scenario-body">
                  <button
                    type="button"
                    className="btn"
                    aria-label={`${scenario.label}: 15 seconds faster`}
                    onClick={() => nudge(index, -TARGET_STEP_SECONDS)}
                  >
                    <Icon name="minus" size={18} />
                  </button>

                  <span className="pace-scenario-value">
                    <span className="pace-scenario-finish num">
                      {formatTotalTime(result.finishSeconds)}
                    </span>
                    <span className="pace-scenario-meta num">
                      {formatPace(result.avgPaceMinPerKm)}/km
                      <span className="pace-scenario-sep" aria-hidden="true">
                        ·
                      </span>
                      {index === 0
                        ? 'baseline'
                        : `${formatSignedDelta(comparison.deltasVsBaseline[index])} vs Goal`}
                    </span>
                  </span>

                  <button
                    type="button"
                    className="btn"
                    aria-label={`${scenario.label}: 15 seconds slower`}
                    onClick={() => nudge(index, TARGET_STEP_SECONDS)}
                  >
                    <Icon name="plus" size={18} />
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-ghost btn-block"
                  disabled={isCurrentPlan}
                  onClick={() => setTargetTimeSeconds(scenario.targetTimeSeconds)}
                >
                  {isCurrentPlan ? 'This is your plan' : 'Use this as my plan'}
                </button>
              </li>
            );
          })}
        </ul>

        <p className="card-note">
          Safe and Stretch sit five minutes either side of your target and move
          with it. All three use your current strategy, so only the finish time
          differs.
        </p>
      </section>

      <DivergenceChart
        comparison={comparison}
        totalDistanceKm={planningDistanceKm}
      />
      <PaceBand />
      <EquivalentRaces />
    </>
  );
}
