import { useTranslation } from 'react-i18next';

import FoodList from './FoodList.tsx';
import NoteList from './NoteList.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatWeekdayShortDate } from '../../utils/raceDates.ts';
import type { CarbLoadDay, CarbLoadIntensity } from '../../utils/fueling.ts';

const INTENSITY_KEY = {
  none: 'fuel.carbLoad.headline.none',
  moderate: 'fuel.carbLoad.headline.moderate',
  full: 'fuel.carbLoad.headline.full',
} as const satisfies Record<CarbLoadIntensity, string>;

/**
 * The days before the race. Each day is one card with one number on it, because
 * the question being answered is only ever "how much carbohydrate today"; the
 * shopping-list detail sits behind a toggle so the days stay scannable.
 */
export default function CarbLoadPlanView() {
  const { t } = useTranslation();
  const { fuelingPlan, setup } = useRace();
  const { intensity, days, raceMorning, guidance, expectedWeightGainKg } =
    fuelingPlan.carbLoad;

  // The date is formatted here rather than in the engine so that switching
  // language re-renders it; the plan itself is memoised on the numbers alone.
  const dayTitle = (day: CarbLoadDay): string =>
    day.dateIso === ''
      ? t('fuel.carbLoad.dayTitle', { count: day.daysBefore })
      : t('fuel.carbLoad.dayTitleWithDate', {
          date: formatWeekdayShortDate(day.dateIso),
          count: day.daysBefore,
        });

  return (
    <div className="fuel-view">
      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">{t(INTENSITY_KEY[intensity])}</h3>
        </div>
        <p className="card-note">
          {t('fuel.carbLoad.weightGainNote', {
            low: expectedWeightGainKg[0],
            high: expectedWeightGainKg[1],
          })}
        </p>
      </section>

      {days.map((day) => (
        <section className="card fuel-stack" key={day.daysBefore}>
          <div className="card-header">
            <h3 className="card-title">{dayTitle(day)}</h3>
          </div>
          <p className="fuel-big">
            <span className="fuel-big-value fuel-big-carb num">
              {t('fuel.stats.grams', { grams: day.carbGrams })}
            </span>
            <span className="fuel-big-sub num">
              {t('fuel.carbLoad.carbsPerKg', { perKg: day.carbGramsPerKg })}
            </span>
          </p>
          <NoteList notes={day.notes} />
          <FoodList foods={day.exampleFoods} />
        </section>
      ))}

      <section className="card fuel-stack fuel-card-highlight">
        <div className="card-header">
          <h3 className="card-title">
            {t('fuel.carbLoad.raceMorningTitle', {
              hours: raceMorning.hoursBefore,
            })}
          </h3>
          <span className="card-hint num">
            {formatWeekdayShortDate(setup.raceDateIso)}
          </span>
        </div>
        <p className="fuel-big">
          <span className="fuel-big-value fuel-big-carb num">
            {t('fuel.stats.grams', { grams: raceMorning.carbGrams })}
          </span>
          <span className="fuel-big-sub num">
            {t('fuel.carbLoad.carbsPerKg', { perKg: raceMorning.carbGramsPerKg })}
          </span>
        </p>
        <NoteList notes={raceMorning.notes} />
        <FoodList foods={raceMorning.exampleFoods} />
      </section>

      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">{t('fuel.carbLoad.howToLoad')}</h3>
        </div>
        <NoteList notes={guidance} />
      </section>
    </div>
  );
}
