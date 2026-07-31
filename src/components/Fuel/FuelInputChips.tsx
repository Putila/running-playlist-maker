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
  description: string;
}

/**
 * The four inputs every number on this screen is derived from, kept in view as
 * a row of chips. A plan built for 20 °C should not be read in silence when the
 * forecast has moved to 27 °C, so the assumptions travel with the answers.
 */
export default function FuelInputChips({ onOpen }: FuelInputChipsProps) {
  const { fuel, fuelingPlan } = useRace();
  const { estimatedSweatRateLPerH, sweatRateIsMeasured } = fuelingPlan.hydration;

  const chips: InputChip[] = [
    {
      key: 'weight',
      icon: 'scale',
      value: `${fuel.weightKg} kg`,
      description: `Body mass ${fuel.weightKg} kilograms`,
    },
    {
      key: 'temperature',
      icon: 'thermometer',
      value: `${fuel.temperatureC} °C`,
      description: `Temperature ${fuel.temperatureC} degrees celsius`,
    },
    {
      key: 'humidity',
      icon: 'droplet',
      value: `${fuel.humidityPct} %`,
      description: `Humidity ${fuel.humidityPct} percent`,
    },
    {
      key: 'sweat',
      icon: 'activity',
      value: `${estimatedSweatRateLPerH} L/h`,
      tag: sweatRateIsMeasured ? 'measured' : 'est.',
      description: `Sweat rate ${estimatedSweatRateLPerH} litres per hour, ${
        sweatRateIsMeasured ? 'measured' : 'estimated'
      }`,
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
          aria-label={`${chip.description}. Edit your details`}
        >
          <Icon name={chip.icon} size={15} />
          <span className="num">{chip.value}</span>
          {chip.tag && <span className="fuel-chip-tag">{chip.tag}</span>}
        </button>
      ))}
    </div>
  );
}
