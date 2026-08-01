import { useTranslation } from 'react-i18next';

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
  const { t } = useTranslation();
  const { fuel, updateFuel, setup, fuelingPlan } = useRace();
  const { estimatedSweatRateLPerH, sweatRateIsMeasured } = fuelingPlan.hydration;
  const startClock = clockAfter(setup.raceStartTime, 0);

  return (
    <Sheet open={open} title={t('fuel.yourDetails')} onClose={onClose}>
      <div className="field-row">
        <NumberField
          id="fuel-weight"
          label={t('fuel.settings.weight')}
          value={fuel.weightKg}
          min={35}
          max={160}
          onChange={(value) => updateFuel({ weightKg: value })}
        />
        <NumberField
          id="fuel-temperature"
          label={t('fuel.settings.temperature')}
          value={fuel.temperatureC}
          min={-10}
          max={40}
          onChange={(value) => updateFuel({ temperatureC: value })}
        />
      </div>
      <p className="card-note">
        {startClock
          ? t('fuel.settings.temperatureNote', { clock: startClock })
          : t('fuel.settings.temperatureNoteNoClock')}
      </p>

      <div className="field-row">
        <NumberField
          id="fuel-humidity"
          label={t('fuel.settings.humidity')}
          value={fuel.humidityPct}
          min={10}
          max={100}
          onChange={(value) => updateFuel({ humidityPct: value })}
        />
        <NumberField
          id="fuel-serving"
          label={t('fuel.settings.carbsPerGel')}
          value={fuel.carbGramsPerServing}
          min={10}
          max={60}
          onChange={(value) => updateFuel({ carbGramsPerServing: value })}
        />
      </div>

      <NumberField
        id="fuel-sodium"
        label={t('fuel.settings.sweatSodium')}
        value={fuel.sweatSodiumMgPerL}
        min={200}
        max={2000}
        step={50}
        hint={t('fuel.settings.sweatSodiumHint')}
        onChange={(value) => updateFuel({ sweatSodiumMgPerL: value })}
      />

      <div className="section-label">{t('fuel.sweatRate')}</div>
      <p className="card-note">
        {sweatRateIsMeasured
          ? t('fuel.settings.usingMeasured', { rate: estimatedSweatRateLPerH })
          : t('fuel.settings.usingEstimated', { rate: estimatedSweatRateLPerH })}
      </p>
      <button
        type="button"
        className="btn btn-ghost btn-block"
        onClick={onOpenSweatTest}
      >
        <Icon name="droplet" size={16} />
        {t('fuel.settings.measureSweatRate')}
      </button>
      {sweatRateIsMeasured && (
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => updateFuel({ sweatRateLPerH: null })}
        >
          {t('fuel.settings.backToEstimate')}
        </button>
      )}
    </Sheet>
  );
}
