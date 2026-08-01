import { useMemo } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import NumberField from '../Fuel/NumberField.tsx';
import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import Sheet from '../ui/Sheet.tsx';
import Stepper from '../ui/Stepper.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatPace } from '../../utils/pace.ts';
import { stepsPerMinuteFor } from '../../utils/cadence.ts';

type Source = 'estimate' | 'measured';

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
  const { t } = useTranslation();
  const { cadence, updateCadence, avgPaceMinPerKm } = useRace();

  const sources: SegmentedOption<Source>[] = useMemo(
    () => [
      { value: 'estimate', label: t('pace.cadence.settings.fromHeight') },
      { value: 'measured', label: t('pace.cadence.settings.fromWatch') },
    ],
    [t],
  );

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
    <Sheet
      open={open}
      title={t('pace.cadence.settings.title')}
      onClose={onClose}
    >
      <Segmented
        options={sources}
        value={source}
        onChange={changeSource}
        ariaLabel={t('pace.cadence.settings.sourceLabel')}
      />

      {source === 'estimate' ? (
        <>
          <NumberField
            id="cadence-height"
            label={t('pace.cadence.settings.heightLabel')}
            value={cadence.heightCm}
            min={140}
            max={210}
            onChange={(value) => updateCadence({ heightCm: value })}
          />
          <p className="card-note">{t('pace.cadence.settings.heightNote')}</p>
        </>
      ) : (
        <>
          <NumberField
            id="cadence-measured"
            label={t('pace.cadence.settings.measuredLabel')}
            value={cadence.measuredStepsPerMinute ?? 170}
            min={120}
            max={240}
            onChange={(value) => updateCadence({ measuredStepsPerMinute: value })}
            hint={t('pace.cadence.settings.measuredHint')}
          />

          <Stepper
            display={formatPace(cadence.measuredAtPaceMinPerKm)}
            unit={t('pace.cadence.settings.measuredAtPace')}
            onDecrement={() => nudgePace(-PACE_STEP_SECONDS)}
            onIncrement={() => nudgePace(PACE_STEP_SECONDS)}
            decrementLabel={t('pace.stepper.paceFaster', {
              count: PACE_STEP_SECONDS,
            })}
            incrementLabel={t('pace.stepper.paceSlower', {
              count: PACE_STEP_SECONDS,
            })}
          />

          <p className="card-note">
            <Trans
              i18nKey="pace.cadence.settings.fitNote"
              values={{ pace: formatPace(avgPaceMinPerKm) }}
              components={{ pace: <span className="num" /> }}
            />
          </p>
        </>
      )}
    </Sheet>
  );
}
