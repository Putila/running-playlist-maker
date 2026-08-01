import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import Sheet from '../ui/Sheet.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { sweatRateFromTest } from '../../utils/fueling.ts';
import { clampNumber } from './fuelFormat.ts';

interface SweatTestSheetProps {
  open: boolean;
  onClose: () => void;
}

interface TestFieldProps {
  id: string;
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  placeholder: string;
  onChange: (value: string) => void;
}

/**
 * A field for one measurement of the test. Unlike the settings fields it may be
 * left empty, because a half-filled test must show nothing rather than a sweat
 * rate computed from zeros.
 */
function TestField({
  id,
  label,
  value,
  min,
  max,
  step,
  placeholder,
  onChange,
}: TestFieldProps) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input input-num"
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => {
          const raw = event.target.value.trim();
          if (raw === '') {
            onChange('');
            return;
          }
          const parsed = Number(raw.replace(',', '.'));
          onChange(Number.isFinite(parsed) ? String(clampNumber(parsed, min, max)) : '');
        }}
      />
    </div>
  );
}

/**
 * The sweat test, which turns a weigh-in either side of a long run into a real
 * sweat rate. It is worth the trouble: every fluid and sodium figure on this
 * screen is otherwise modelled from pace and weather rather than measured.
 */
export default function SweatTestSheet({ open, onClose }: SweatTestSheetProps) {
  const { t } = useTranslation();
  const { updateFuel } = useRace();
  const [weightBefore, setWeightBefore] = useState('');
  const [weightAfter, setWeightAfter] = useState('');
  const [fluidDrunk, setFluidDrunk] = useState('');
  const [urine, setUrine] = useState('');
  const [duration, setDuration] = useState('');

  const beforeKg = Number(weightBefore);
  const afterKg = Number(weightAfter);
  const durationMinutes = Number(duration);

  const ready =
    weightBefore !== '' &&
    weightAfter !== '' &&
    duration !== '' &&
    Number.isFinite(beforeKg) &&
    Number.isFinite(afterKg) &&
    Number.isFinite(durationMinutes) &&
    durationMinutes > 0;

  const result = ready
    ? sweatRateFromTest({
        weightBeforeKg: beforeKg,
        weightAfterKg: afterKg,
        fluidDrunkMl: fluidDrunk === '' ? 0 : Number(fluidDrunk),
        urineMl: urine === '' ? 0 : Number(urine),
        durationMinutes,
      })
    : null;

  const usable = result !== null && result > 0;

  return (
    <Sheet open={open} title={t('fuel.sweatTest.title')} onClose={onClose}>
      <p className="card-note">{t('fuel.sweatTest.intro')}</p>

      <div className="field-row">
        <TestField
          id="sweat-before"
          label={t('fuel.sweatTest.weightBefore')}
          value={weightBefore}
          min={35}
          max={160}
          step={0.1}
          placeholder={t('fuel.sweatTest.weightBeforePlaceholder')}
          onChange={setWeightBefore}
        />
        <TestField
          id="sweat-after"
          label={t('fuel.sweatTest.weightAfter')}
          value={weightAfter}
          min={35}
          max={160}
          step={0.1}
          placeholder={t('fuel.sweatTest.weightAfterPlaceholder')}
          onChange={setWeightAfter}
        />
      </div>

      <div className="field-row">
        <TestField
          id="sweat-drunk"
          label={t('fuel.sweatTest.fluidDrunk')}
          value={fluidDrunk}
          min={0}
          max={5000}
          step={50}
          placeholder={t('fuel.sweatTest.fluidDrunkPlaceholder')}
          onChange={setFluidDrunk}
        />
        <TestField
          id="sweat-urine"
          label={t('fuel.sweatTest.urine')}
          value={urine}
          min={0}
          max={2000}
          step={50}
          placeholder={t('fuel.sweatTest.urinePlaceholder')}
          onChange={setUrine}
        />
      </div>

      <TestField
        id="sweat-duration"
        label={t('fuel.sweatTest.duration')}
        value={duration}
        min={10}
        max={360}
        step={5}
        placeholder={t('fuel.sweatTest.durationPlaceholder')}
        onChange={setDuration}
      />

      <div className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">{t('fuel.sweatTest.resultTitle')}</h3>
        </div>
        {result === null ? (
          <p className="card-note">{t('fuel.sweatTest.fillIn')}</p>
        ) : (
          <p className="fuel-big">
            <span className="fuel-big-value fuel-big-water num">
              {t('fuel.sweatRateValue', { rate: result })}
            </span>
            <span className="fuel-big-sub num">
              {t('fuel.sweatTest.over', { minutes: durationMinutes })}
            </span>
          </p>
        )}
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={!usable}
          onClick={() => {
            if (result === null || result <= 0) return;
            updateFuel({ sweatRateLPerH: result });
            onClose();
          }}
        >
          {t('fuel.sweatTest.useValue')}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => {
            updateFuel({ sweatRateLPerH: null });
            onClose();
          }}
        >
          {t('fuel.settings.backToEstimate')}
        </button>
      </div>
    </Sheet>
  );
}
