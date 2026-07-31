import { useMemo } from 'react';

import Icon from '../ui/Icon.tsx';
import { usePersistentState } from '../../hooks/usePersistentState.ts';
import { formatPace } from '../../utils/pace.ts';
import { clockAfter } from '../../utils/raceDates.ts';
import type { FuelingPlan } from '../../utils/fueling.ts';
import type { FuelSettings } from '../../types/index.ts';

interface RaceDayChecklistProps {
  fuelingPlan: FuelingPlan;
  fuel: FuelSettings;
  raceStartTime: string;
  avgPaceMinPerKm: number;
  hasRoute: boolean;
  playlistSaved: boolean;
}

interface ChecklistItem {
  id: string;
  text: string;
  hint?: string;
  /** Items the plan ticks for you, from the state of the other tabs. */
  auto?: boolean;
  autoDone?: boolean;
}

const STORAGE_KEY = 'plan_checklist';

const SECONDS_PER_HOUR = 3600;

/**
 * A tick-list built out of this runner's actual numbers. Generic race-day advice
 * gets skimmed and forgotten; "carry 6 gels" and "breakfast at 12:00" get done.
 */
export default function RaceDayChecklist({
  fuelingPlan,
  fuel,
  raceStartTime,
  avgPaceMinPerKm,
  hasRoute,
  playlistSaved,
}: RaceDayChecklistProps) {
  const [checked, setChecked] = usePersistentState<Record<string, boolean>>(
    STORAGE_KEY,
    {},
  );

  const items = useMemo<ChecklistItem[]>(() => {
    const { inRace, hydration, carbLoad } = fuelingPlan;
    const morning = carbLoad.raceMorning;
    const preLoad = hydration.preRace[0];
    const breakfastClock = clockAfter(
      raceStartTime,
      -morning.hoursBefore * SECONDS_PER_HOUR,
    );

    const list: ChecklistItem[] = [
      {
        id: 'breakfast',
        text: `Breakfast ${morning.hoursBefore} h before: ${morning.carbGrams} g carbs`,
        hint: breakfastClock
          ? `About ${breakfastClock}, low fibre and low fat`
          : 'Low fibre and low fat',
      },
    ];

    if (preLoad) {
      list.push({
        id: 'preload',
        text: `Drink ${preLoad.fluidMl} ml ${preLoad.label}`,
        hint: preLoad.sodiumMg > 0 ? `With about ${preLoad.sodiumMg} mg sodium` : undefined,
      });
    }

    if (inRace.servingCount > 0) {
      list.push({
        id: 'gels',
        text: `Carry ${inRace.servingCount} gels (${inRace.totalCarbGrams} g of carbs)`,
        hint: `${inRace.carbGramsPerServing} g each, one about every ${Math.max(
          1,
          Math.round(inRace.raceDurationSeconds / 60 / inRace.servingCount),
        )} min`,
      });
    }

    list.push(
      {
        id: 'fluid',
        text: `Fill bottle: ${hydration.inRaceFluidMlPerHour} ml per hour`,
        hint: `About ${inRace.totalFluidMl} ml across the race`,
      },
      {
        id: 'shoes',
        text: 'Shoes you have already raced or run long in',
      },
      {
        id: 'number',
        text: 'Race number and safety pins',
      },
      {
        id: 'lube',
        text: 'Anti-chafe tape or lube',
      },
      {
        id: 'kit',
        text: `Kit for ${fuel.temperatureC} C and ${fuel.humidityPct}% humidity`,
        hint: 'Check the forecast again the night before',
      },
      {
        id: 'charge',
        text: 'Watch and phone charged, playlist saved offline',
      },
      {
        id: 'pacing',
        text: `Pace plan on your wrist: ${formatPace(avgPaceMinPerKm)}/km average`,
      },
      {
        id: 'route',
        text: 'Route loaded',
        auto: true,
        autoDone: hasRoute,
        hint: hasRoute ? 'Loaded on the Route tab' : 'Add a GPX on the Route tab',
      },
      {
        id: 'playlist',
        text: 'Playlist saved to Spotify',
        auto: true,
        autoDone: playlistSaved,
        hint: playlistSaved
          ? 'Order pushed from the Music tab'
          : 'Save the new order on the Music tab',
      },
    );

    return list;
  }, [fuelingPlan, fuel, raceStartTime, avgPaceMinPerKm, hasRoute, playlistSaved]);

  const isDone = (item: ChecklistItem) =>
    item.auto ? item.autoDone === true : checked[item.id] === true;

  const doneCount = items.filter(isDone).length;
  const manualDoneCount = items.filter((item) => !item.auto && isDone(item)).length;
  const percent = items.length === 0 ? 0 : Math.round((doneCount / items.length) * 100);

  const toggle = (id: string) => {
    setChecked((previous) => ({ ...previous, [id]: !previous[id] }));
  };

  return (
    <section className="card">
      <div className="card-header">
        <h3 className="card-title">Race-day checklist</h3>
        {manualDoneCount > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChecked({})}>
            Clear
          </button>
        )}
      </div>

      <div className="plan-progress">
        <p className="plan-progress-text num">
          {doneCount} of {items.length} done
        </p>
        <div
          className="plan-progress-track"
          role="progressbar"
          aria-valuenow={doneCount}
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-label="Checklist progress"
        >
          <div className="plan-progress-fill" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <ul className="plan-check-list">
        {items.map((item) => {
          const done = isDone(item);
          const box = (
            <span
              className={done ? 'plan-check-box plan-check-box-on' : 'plan-check-box'}
              aria-hidden="true"
            >
              {done && <Icon name="check" size={14} strokeWidth={3} />}
            </span>
          );
          const body = (
            <span className="plan-check-body">
              <span className="plan-check-text">{item.text}</span>
              {item.hint && <span className="plan-check-hint">{item.hint}</span>}
            </span>
          );

          if (item.auto) {
            return (
              <li key={item.id} className={done ? 'plan-check plan-check-done' : 'plan-check'}>
                {box}
                {body}
              </li>
            );
          }

          return (
            <li key={item.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                className={done ? 'plan-check plan-check-done' : 'plan-check'}
                onClick={() => toggle(item.id)}
              >
                {box}
                {body}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
