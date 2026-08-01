import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import { usePersistentState } from '../../hooks/usePersistentState.ts';
import { formatPace } from '../../utils/pace.ts';
import { formatInteger } from '../../utils/locale.ts';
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
  const { t } = useTranslation();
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
        text: t('plan.checklist.breakfast', {
          hours: formatInteger(morning.hoursBefore),
          grams: formatInteger(morning.carbGrams),
        }),
        hint: breakfastClock
          ? t('plan.checklist.breakfastHintClock', { clock: breakfastClock })
          : t('plan.checklist.breakfastHint'),
      },
    ];

    if (preLoad) {
      // The step's own label is prose in the fuelling planner's language; the
      // hours it holds survive translation, so the sentence is rebuilt here.
      list.push({
        id: 'preload',
        text:
          preLoad.hoursBefore >= 1
            ? t('plan.checklist.preloadHours', {
                ml: formatInteger(preLoad.fluidMl),
                hours: formatInteger(preLoad.hoursBefore),
              })
            : t('plan.checklist.preloadMinutes', {
                ml: formatInteger(preLoad.fluidMl),
                minutes: formatInteger(preLoad.hoursBefore * 60),
              }),
        hint:
          preLoad.sodiumMg > 0
            ? t('plan.checklist.preloadHint', { mg: formatInteger(preLoad.sodiumMg) })
            : undefined,
      });
    }

    if (inRace.servingCount > 0) {
      list.push({
        id: 'gels',
        text: t('plan.checklist.gels', {
          count: inRace.servingCount,
          grams: formatInteger(inRace.totalCarbGrams),
        }),
        hint: t('plan.checklist.gelsHint', {
          grams: formatInteger(inRace.carbGramsPerServing),
          minutes: formatInteger(
            Math.max(1, Math.round(inRace.raceDurationSeconds / 60 / inRace.servingCount)),
          ),
        }),
      });
    }

    list.push(
      {
        id: 'fluid',
        text: t('plan.checklist.fluid', {
          ml: formatInteger(hydration.inRaceFluidMlPerHour),
        }),
        hint: t('plan.checklist.fluidHint', { ml: formatInteger(inRace.totalFluidMl) }),
      },
      {
        id: 'shoes',
        text: t('plan.checklist.shoes'),
      },
      {
        id: 'number',
        text: t('plan.checklist.number'),
      },
      {
        id: 'lube',
        text: t('plan.checklist.lube'),
      },
      {
        id: 'kit',
        text: t('plan.checklist.kit', {
          temperature: formatInteger(fuel.temperatureC),
          humidity: formatInteger(fuel.humidityPct),
        }),
        hint: t('plan.checklist.kitHint'),
      },
      {
        id: 'charge',
        text: t('plan.checklist.charge'),
      },
      {
        id: 'pacing',
        text: t('plan.checklist.pacing', { pace: formatPace(avgPaceMinPerKm) }),
      },
      {
        id: 'route',
        text: t('plan.checklist.route'),
        auto: true,
        autoDone: hasRoute,
        hint: hasRoute
          ? t('plan.checklist.routeHintLoaded')
          : t('plan.checklist.routeHintMissing'),
      },
      {
        id: 'playlist',
        text: t('plan.checklist.playlist'),
        auto: true,
        autoDone: playlistSaved,
        hint: playlistSaved
          ? t('plan.checklist.playlistHintSaved')
          : t('plan.checklist.playlistHintMissing'),
      },
    );

    return list;
  }, [fuelingPlan, fuel, raceStartTime, avgPaceMinPerKm, hasRoute, playlistSaved, t]);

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
        <h3 className="card-title">{t('plan.checklist.title')}</h3>
        {manualDoneCount > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChecked({})}>
            {t('plan.checklist.clear')}
          </button>
        )}
      </div>

      <div className="plan-progress">
        <p className="plan-progress-text num">
          {t('plan.checklist.progress', { done: doneCount, total: items.length })}
        </p>
        <div
          className="plan-progress-track"
          role="progressbar"
          aria-valuenow={doneCount}
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-label={t('plan.checklist.progressAriaLabel')}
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
