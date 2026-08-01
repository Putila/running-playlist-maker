import { useTranslation } from 'react-i18next';

import Icon, { type IconName } from '../ui/Icon.tsx';
import { useRace } from '../../state/RaceStore.tsx';

interface FuelInputChipsProps {
  onOpen: () => void;
}

interface InputChip {
  key: string;
  icon: IconName;
  value: string;
  tag?: string;
  /** Reads as a sentence on its own, because it is the whole aria-label. */
  ariaLabel: string;
}

/**
 * The four inputs every number on this screen is derived from, kept in view as
 * a row of chips. A plan built for 20 °C should not be read in silence when the
 * forecast has moved to 27 °C, so the assumptions travel with the answers.
 */
export default function FuelInputChips({ onOpen }: FuelInputChipsProps) {
  const { t } = useTranslation();
  const { fuel, fuelingPlan } = useRace();
  const { estimatedSweatRateLPerH, sweatRateIsMeasured } = fuelingPlan.hydration;

  const chips: InputChip[] = [
    {
      key: 'weight',
      icon: 'scale',
      value: t('fuel.chips.weightValue', { value: fuel.weightKg }),
      ariaLabel: t('fuel.chips.weightAria', { value: fuel.weightKg }),
    },
    {
      key: 'temperature',
      icon: 'thermometer',
      value: t('fuel.chips.temperatureValue', { value: fuel.temperatureC }),
      ariaLabel: t('fuel.chips.temperatureAria', { value: fuel.temperatureC }),
    },
    {
      key: 'humidity',
      icon: 'droplet',
      value: t('fuel.chips.humidityValue', { value: fuel.humidityPct }),
      ariaLabel: t('fuel.chips.humidityAria', { value: fuel.humidityPct }),
    },
    {
      key: 'sweat',
      icon: 'activity',
      value: t('fuel.sweatRateValue', { rate: estimatedSweatRateLPerH }),
      tag: sweatRateIsMeasured
        ? t('fuel.chips.tagMeasured')
        : t('fuel.chips.tagEstimated'),
      ariaLabel: sweatRateIsMeasured
        ? t('fuel.chips.sweatRateMeasuredAria', { value: estimatedSweatRateLPerH })
        : t('fuel.chips.sweatRateEstimatedAria', { value: estimatedSweatRateLPerH }),
    },
  ];

  return (
    <div className="chip-row">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className="chip fuel-chip"
          onClick={onOpen}
          aria-label={chip.ariaLabel}
        >
          <Icon name={chip.icon} size={15} />
          <span className="num">{chip.value}</span>
          {chip.tag && <span className="fuel-chip-tag">{chip.tag}</span>}
        </button>
      ))}
    </div>
  );
}
