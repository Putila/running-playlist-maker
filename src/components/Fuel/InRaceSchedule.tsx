import Icon, { type IconName } from '../ui/Icon.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatTotalTime } from '../../utils/pace.ts';
import { clockAfter, formatMinutesSeconds } from '../../utils/raceDates.ts';
import type { FuelItemKind, ScheduledFuelItem } from '../../utils/raceSchedule.ts';
import { formatKm } from './fuelFormat.ts';

const KIND_ICON: Record<FuelItemKind, IconName> = {
  gel: 'zap',
  drink: 'cup',
  water: 'droplet',
  electrolyte: 'droplet',
};

/** Carbohydrate is yellow and fluid is blue everywhere in the app. */
const KIND_CLASS: Record<FuelItemKind, string> = {
  gel: 'fuel-node-gel',
  drink: 'fuel-node-drink',
  water: 'fuel-node-drink',
  electrolyte: 'fuel-node-drink',
};

function ScheduleNode({ item }: { item: ScheduledFuelItem }) {
  const stationName = item.station?.name ?? '';
  const hasFigures = item.carbGrams > 0 || item.fluidMl > 0 || item.sodiumMg > 0;

  return (
    <li className={`fuel-node ${KIND_CLASS[item.kind]}`}>
      <span className="fuel-node-marker">
        <Icon name={KIND_ICON[item.kind]} size={15} />
      </span>
      <div className="fuel-node-body">
        <div className="fuel-node-head">
          <span className="fuel-node-label">{item.label}</span>
          {item.clockTime && (
            <span className="fuel-node-clock num">{item.clockTime}</span>
          )}
        </div>
        <p className="fuel-node-meta num">
          {formatKm(item.distance)} · {formatMinutesSeconds(item.elapsedSeconds)}
        </p>
        {stationName !== '' && (
          <p className="fuel-node-station">
            <Icon name="cup" size={14} />
            <span className="truncate">{stationName}</span>
          </p>
        )}
        {hasFigures && (
          <div className="fuel-figures">
            {item.carbGrams > 0 && (
              <span className="fuel-figure fuel-figure-carb num">
                {item.carbGrams} g carbs
              </span>
            )}
            {item.fluidMl > 0 && (
              <span className="fuel-figure fuel-figure-water num">
                {item.fluidMl} ml
              </span>
            )}
            {item.sodiumMg > 0 && (
              <span className="fuel-figure num">{item.sodiumMg} mg sodium</span>
            )}
          </div>
        )}
        {/* item.detail restates the station and the quantities, which are both
            already on their own lines above. Only show it when it is adding
            something — a gel with no station attached, for instance. */}
        {stationName === '' && <p className="fuel-node-detail">{item.detail}</p>}
      </div>
    </li>
  );
}

/**
 * The race read as a running order: every gel and every cup at the kilometre and
 * the clock time you will meet it. This is what gets looked at on the start line,
 * so it is a plain vertical list rather than anything that needs a gesture.
 */
export default function InRaceSchedule() {
  const { fuelSchedule, setup, finishSeconds, planningDistanceKm } = useRace();

  if (fuelSchedule.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <Icon name="cup" size={34} className="empty-state-icon" />
          <p className="empty-state-title">Nothing to schedule yet</p>
          <p className="empty-state-text">
            Load your race GPX on the Route tab and set a target time. Once the
            route is in, and especially when its drinks stations are tagged as
            waypoints, every gel and cup gets a kilometre and a clock time.
          </p>
        </div>
      </section>
    );
  }

  const startClock = clockAfter(setup.raceStartTime, 0);
  const finishClock = clockAfter(setup.raceStartTime, finishSeconds);

  return (
    <section className="card card-flush">
      <div className="card-header fuel-flush-header">
        <h3 className="card-title">Schedule</h3>
        {startClock && <span className="card-hint num">{startClock} start</span>}
      </div>
      <ol className="fuel-timeline">
        <li className="fuel-node fuel-node-edge">
          <span className="fuel-node-marker">
            <Icon name="stopwatch" size={15} />
          </span>
          <div className="fuel-node-body">
            <div className="fuel-node-head">
              <span className="fuel-node-label">Start</span>
              {startClock && (
                <span className="fuel-node-clock num">{startClock}</span>
              )}
            </div>
            <p className="fuel-node-meta num">{formatKm(0)}</p>
          </div>
        </li>

        {fuelSchedule.map((item) => (
          <ScheduleNode key={item.id} item={item} />
        ))}

        <li className="fuel-node fuel-node-edge">
          <span className="fuel-node-marker">
            <Icon name="flag" size={15} />
          </span>
          <div className="fuel-node-body">
            <div className="fuel-node-head">
              <span className="fuel-node-label">Finish</span>
              {finishClock && (
                <span className="fuel-node-clock num">{finishClock}</span>
              )}
            </div>
            <p className="fuel-node-meta num">
              {formatKm(planningDistanceKm * 1000)} ·{' '}
              {formatTotalTime(finishSeconds)}
            </p>
          </div>
        </li>
      </ol>
    </section>
  );
}
