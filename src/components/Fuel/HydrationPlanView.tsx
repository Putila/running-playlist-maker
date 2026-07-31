import Icon from '../ui/Icon.tsx';
import Stat from '../ui/Stat.tsx';
import NoteList from './NoteList.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { clockBeforeStart } from './fuelFormat.ts';

/** Warnings that name this risk get the louder treatment. */
const DANGER_KEYWORDS = ['hyponatra', 'hyponatre'];

function isDanger(warning: string): boolean {
  const lower = warning.toLowerCase();
  return DANGER_KEYWORDS.some((keyword) => lower.includes(keyword));
}

/**
 * Everything to drink, from the day before to the finish line.
 *
 * The warnings sit in the open at the bottom rather than behind a toggle: the
 * failure modes here run in both directions, and the one that lands people in a
 * medical tent is drinking too much, not too little.
 */
export default function HydrationPlanView() {
  const { fuelingPlan, setup, fuelSchedule } = useRace();
  const { hydration } = fuelingPlan;

  // What the drinks stations can actually deliver, against what the plan asks
  // for. A cup on the move holds far less than an hourly target implies.
  const scheduledFluidMl = fuelSchedule.reduce((sum, item) => sum + item.fluidMl, 0);
  const fluidShortfallMl = Math.max(
    0,
    fuelingPlan.inRace.totalFluidMl - scheduledFluidMl,
  );
  const stationCount = fuelSchedule.filter((item) => item.fluidMl > 0).length;

  return (
    <div className="fuel-view">
      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">Sweat rate</h3>
          <span className="card-hint">
            {hydration.sweatRateIsMeasured ? 'measured' : 'estimated'}
          </span>
        </div>
        <p className="fuel-big">
          <span className="fuel-big-value fuel-big-water num">
            {hydration.estimatedSweatRateLPerH} L/h
          </span>
          <span className="fuel-big-sub num">
            about {hydration.estimatedSweatLossL} L across the whole race
          </span>
        </p>
        {!hydration.sweatRateIsMeasured && (
          <p className="card-note">
            A weigh-in before and after one long run in similar weather beats this
            estimate outright. Open Your details to run the numbers.
          </p>
        )}
      </section>

      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">The day before</h3>
        </div>
        <p className="fuel-big">
          <span className="fuel-big-value fuel-big-water num">
            {hydration.dayBeforeFluidMl} ml
          </span>
          <span className="fuel-big-sub">
            spread across the day, aiming for pale-yellow urine
          </span>
        </p>
      </section>

      <section className="card card-flush">
        <div className="fuel-flush-header">
          <h3 className="card-title">Race morning</h3>
        </div>
        <ol className="fuel-timeline">
          {hydration.preRace.map((step) => {
            const clock = clockBeforeStart(setup.raceStartTime, step.hoursBefore);
            return (
              <li className="fuel-node fuel-node-drink" key={step.label}>
                <span className="fuel-node-marker" aria-hidden="true">
                  <Icon name="cup" size={14} />
                </span>
                <div className="fuel-node-body">
                  <div className="fuel-node-head">
                    <span className="fuel-node-label">{step.label}</span>
                    {clock && <span className="fuel-node-clock num">{clock}</span>}
                  </div>
                  <div className="fuel-node-meta num">
                    <span className="fuel-figure fuel-figure-water">
                      {step.fluidMl} ml
                    </span>
                    {step.sodiumMg > 0 && (
                      <span className="fuel-figure">{step.sodiumMg} mg sodium</span>
                    )}
                  </div>
                  <NoteList notes={step.notes} dense />
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">During the race</h3>
        </div>
        <div className="stat-grid">
          <Stat
            label="Fluid"
            value={`${hydration.inRaceFluidMlPerHour} ml/h`}
            sub={`ceiling ${hydration.maxFluidMlPerHour} ml/h`}
            tone="water"
          />
          <Stat
            label="Sodium"
            value={`${hydration.inRaceSodiumMgPerHour} mg/h`}
            tone="water"
          />
          <Stat
            label="Mass loss"
            value={`${hydration.projectedBodyMassLossPct.toFixed(1)} %`}
            sub="of body mass"
          />
        </div>

        {fluidShortfallMl > 100 && stationCount > 0 && (
          <p className="card-note">
            The {stationCount} drinks stations on this route add up to about{' '}
            {scheduledFluidMl} ml, roughly {fluidShortfallMl} ml short of the
            hourly target. Nobody drinks more than about 250 ml from a cup on the
            move, so carry a bottle if you want to close that gap.
          </p>
        )}
      </section>

      {hydration.warnings.length > 0 && (
        <div className="fuel-warnings">
          {hydration.warnings.map((warning) => (
            <div
              key={warning}
              className={`notice ${isDanger(warning) ? 'notice-danger' : 'notice-warn'}`}
            >
              <Icon name="alert" size={18} className="notice-icon" />
              <span>{warning}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
