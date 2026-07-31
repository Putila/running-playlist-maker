import Icon from '../ui/Icon.tsx';
import Sheet from '../ui/Sheet.tsx';
import NumberField from './NumberField.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { clockAfter } from '../../utils/raceDates.ts';

interface FuelSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenSweatTest: () => void;
}

/**
 * The inputs behind every number on the Fuel tab. They are set once in a
 * training block and then read for months, so they live in a sheet instead of
 * taking up the top third of the screen.
 */
export default function FuelSettingsSheet({
  open,
  onClose,
  onOpenSweatTest,
}: FuelSettingsSheetProps) {
  const { fuel, updateFuel, setup, fuelingPlan } = useRace();
  const { estimatedSweatRateLPerH, sweatRateIsMeasured } = fuelingPlan.hydration;
  const startClock = clockAfter(setup.raceStartTime, 0);

  return (
    <Sheet open={open} title="Your details" onClose={onClose}>
      <div className="field-row">
        <NumberField
          id="fuel-weight"
          label="Weight (kg)"
          value={fuel.weightKg}
          min={35}
          max={160}
          onChange={(value) => updateFuel({ weightKg: value })}
        />
        <NumberField
          id="fuel-temperature"
          label="Temperature (°C)"
          value={fuel.temperatureC}
          min={-10}
          max={40}
          onChange={(value) => updateFuel({ temperatureC: value })}
        />
      </div>
      <p className="card-note">
        Helsinki in late August is typically 15-22 °C
        {startClock ? `, and this race starts at ${startClock}` : ''}. Change the
        temperature when the forecast changes: it moves your sweat rate, and with
        it every fluid number.
      </p>

      <div className="field-row">
        <NumberField
          id="fuel-humidity"
          label="Humidity (%)"
          value={fuel.humidityPct}
          min={10}
          max={100}
          onChange={(value) => updateFuel({ humidityPct: value })}
        />
        <NumberField
          id="fuel-serving"
          label="Carbs per gel (g)"
          value={fuel.carbGramsPerServing}
          min={10}
          max={60}
          onChange={(value) => updateFuel({ carbGramsPerServing: value })}
        />
      </div>

      <NumberField
        id="fuel-sodium"
        label="Sweat sodium (mg/L)"
        value={fuel.sweatSodiumMgPerL}
        min={200}
        max={2000}
        step={50}
        hint="Most people sit near 900 mg/L. Go much higher only if you are a salty sweater who leaves white marks on a dark race top."
        onChange={(value) => updateFuel({ sweatSodiumMgPerL: value })}
      />

      <div className="section-label">Sweat rate</div>
      <p className="card-note">
        Using {estimatedSweatRateLPerH} L/h,{' '}
        {sweatRateIsMeasured
          ? 'measured in your own sweat test.'
          : 'estimated from your pace, body mass and these conditions.'}
      </p>
      <button
        type="button"
        className="btn btn-ghost btn-block"
        onClick={onOpenSweatTest}
      >
        <Icon name="droplet" size={16} />
        Measure my sweat rate
      </button>
      {sweatRateIsMeasured && (
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => updateFuel({ sweatRateLPerH: null })}
        >
          Back to estimate
        </button>
      )}
    </Sheet>
  );
}
