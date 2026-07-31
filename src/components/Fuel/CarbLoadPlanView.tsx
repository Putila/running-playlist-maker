import FoodList from './FoodList.tsx';
import NoteList from './NoteList.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatWeekdayShortDate } from '../../utils/raceDates.ts';
import type { CarbLoadIntensity } from '../../utils/fueling.ts';
import { formatRange } from './fuelFormat.ts';

const INTENSITY_HEADLINE: Record<CarbLoadIntensity, string> = {
  none: 'No loading needed for a race this short',
  moderate: 'Moderate carb load',
  full: 'Full carb load',
};

/**
 * The days before the race. Each day is one card with one number on it, because
 * the question being answered is only ever "how much carbohydrate today"; the
 * shopping-list detail sits behind a toggle so the days stay scannable.
 */
export default function CarbLoadPlanView() {
  const { fuelingPlan, setup } = useRace();
  const { intensity, days, raceMorning, guidance, expectedWeightGainKg } =
    fuelingPlan.carbLoad;

  return (
    <div className="fuel-view">
      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">{INTENSITY_HEADLINE[intensity]}</h3>
        </div>
        <p className="card-note">
          Expect the scales to read {formatRange(expectedWeightGainKg)} kg more on
          race morning. That is glycogen and the water stored with it, not fat.
        </p>
      </section>

      {days.map((day) => (
        <section className="card fuel-stack" key={day.daysBefore}>
          <div className="card-header">
            <h3 className="card-title">{day.label}</h3>
          </div>
          <p className="fuel-big">
            <span className="fuel-big-value fuel-big-carb num">
              {day.carbGrams} g
            </span>
            <span className="fuel-big-sub num">
              {day.carbGramsPerKg} g/kg of carbohydrate
            </span>
          </p>
          <NoteList notes={day.notes} />
          <FoodList foods={day.exampleFoods} />
        </section>
      ))}

      <section className="card fuel-stack fuel-card-highlight">
        <div className="card-header">
          <h3 className="card-title">
            Race morning, {raceMorning.hoursBefore} h before
          </h3>
          <span className="card-hint num">
            {formatWeekdayShortDate(setup.raceDateIso)}
          </span>
        </div>
        <p className="fuel-big">
          <span className="fuel-big-value fuel-big-carb num">
            {raceMorning.carbGrams} g
          </span>
          <span className="fuel-big-sub num">
            {raceMorning.carbGramsPerKg} g/kg of carbohydrate
          </span>
        </p>
        <NoteList notes={raceMorning.notes} />
        <FoodList foods={raceMorning.exampleFoods} />
      </section>

      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">How to load</h3>
        </div>
        <NoteList notes={guidance} />
      </section>
    </div>
  );
}
