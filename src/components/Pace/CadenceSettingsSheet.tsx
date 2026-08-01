import NumberField from '../Fuel/NumberField.tsx';
import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import Sheet from '../ui/Sheet.tsx';
import Stepper from '../ui/Stepper.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatPace } from '../../utils/pace.ts';
import { stepsPerMinuteFor } from '../../utils/cadence.ts';

type Source = 'estimate' | 'measured';

const SOURCES: SegmentedOption<Source>[] = [
  { value: 'estimate', label: 'From height' },
  { value: 'measured', label: 'From my watch' },
];

/** Seconds per km moved by one tap, matching the split editor. */
const PACE_STEP_SECONDS = 5;
const MIN_PACE_MIN_PER_KM = 2.5;
const MAX_PACE_MIN_PER_KM = 15;

interface CadenceSettingsSheetProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Where the step rate comes from.
 *
 * The pace a measurement was taken at is asked for rather than assumed: an easy
 * long run and a tempo run give very different cadences, and a watch's average
 * is almost never from race pace. Without it the number could not be projected
 * onto the rest of the plan.
 */
export default function CadenceSettingsSheet({
  open,
  onClose,
}: CadenceSettingsSheetProps) {
  const { cadence, updateCadence, avgPaceMinPerKm } = useRace();

  const source: Source =
    cadence.measuredStepsPerMinute === null ? 'estimate' : 'measured';

  const changeSource = (next: Source) => {
    if (next === 'estimate') {
      updateCadence({ measuredStepsPerMinute: null });
      return;
    }
    // Seed with what the model already predicts at the current race pace, so
    // the field opens on a sane number instead of an empty box.
    updateCadence({
      measuredStepsPerMinute: stepsPerMinuteFor(avgPaceMinPerKm, cadence.heightCm),
      measuredAtPaceMinPerKm: avgPaceMinPerKm,
    });
  };

  const nudgePace = (deltaSeconds: number) => {
    const next = cadence.measuredAtPaceMinPerKm + deltaSeconds / 60;
    if (next < MIN_PACE_MIN_PER_KM || next > MAX_PACE_MIN_PER_KM) return;
    updateCadence({ measuredAtPaceMinPerKm: next });
  };

  return (
    <Sheet open={open} title="Cadence" onClose={onClose}>
      <Segmented
        options={SOURCES}
        value={source}
        onChange={changeSource}
        ariaLabel="Where the cadence target comes from"
      />

      {source === 'estimate' ? (
        <>
          <NumberField
            id="cadence-height"
            label="Height (cm)"
            value={cadence.heightCm}
            min={140}
            max={210}
            onChange={(value) => updateCadence({ heightCm: value })}
          />
          <p className="card-note">
            Taller runners take longer steps and turn over more slowly at the
            same speed. This correction is a rule of thumb rather than a
            published figure, so it is only a starting point — a reading off
            your watch replaces it entirely.
          </p>
        </>
      ) : (
        <>
          <NumberField
            id="cadence-measured"
            label="Cadence (steps per minute)"
            value={cadence.measuredStepsPerMinute ?? 170}
            min={120}
            max={240}
            onChange={(value) => updateCadence({ measuredStepsPerMinute: value })}
            hint="Your watch's average cadence, not stride rate. If it reports around 85, double it."
          />

          <Stepper
            display={formatPace(cadence.measuredAtPaceMinPerKm)}
            unit="pace it was measured at"
            onDecrement={() => nudgePace(-PACE_STEP_SECONDS)}
            onIncrement={() => nudgePace(PACE_STEP_SECONDS)}
            decrementLabel={`${PACE_STEP_SECONDS} seconds per km faster`}
            incrementLabel={`${PACE_STEP_SECONDS} seconds per km slower`}
          />

          <p className="card-note">
            The whole plan is fitted from this one point, so it is worth getting
            the pace right. Your race pace is currently{' '}
            <span className="num">{formatPace(avgPaceMinPerKm)}</span>/km.
          </p>
        </>
      )}
    </Sheet>
  );
}
