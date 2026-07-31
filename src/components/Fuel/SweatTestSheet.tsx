import { useState } from 'react';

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
    <Sheet open={open} title="Measure your sweat rate" onClose={onClose}>
      <p className="card-note">
        Weigh yourself naked immediately before and immediately after a run at
        race effort, ideally in weather like race day. Write down every millilitre
        you drink during that run, and how long it took.
      </p>

      <div className="field-row">
        <TestField
          id="sweat-before"
          label="Weight before (kg)"
          value={weightBefore}
          min={35}
          max={160}
          step={0.1}
          placeholder="72.4"
          onChange={setWeightBefore}
        />
        <TestField
          id="sweat-after"
          label="Weight after (kg)"
          value={weightAfter}
          min={35}
          max={160}
          step={0.1}
          placeholder="71.1"
          onChange={setWeightAfter}
        />
      </div>

      <div className="field-row">
        <TestField
          id="sweat-drunk"
          label="Fluid drunk (ml)"
          value={fluidDrunk}
          min={0}
          max={5000}
          step={50}
          placeholder="500"
          onChange={setFluidDrunk}
        />
        <TestField
          id="sweat-urine"
          label="Urine, optional (ml)"
          value={urine}
          min={0}
          max={2000}
          step={50}
          placeholder="0"
          onChange={setUrine}
        />
      </div>

      <TestField
        id="sweat-duration"
        label="Duration (min)"
        value={duration}
        min={10}
        max={360}
        step={5}
        placeholder="90"
        onChange={setDuration}
      />

      <div className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">Your sweat rate</h3>
        </div>
        {result === null ? (
          <p className="card-note">
            Fill in both weights and the duration to see the number.
          </p>
        ) : (
          <p className="fuel-big">
            <span className="fuel-big-value fuel-big-water num">{result} L/h</span>
            <span className="fuel-big-sub num">
              over {durationMinutes} min of running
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
          Use this value
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => {
            updateFuel({ sweatRateLPerH: null });
            onClose();
          }}
        >
          Back to estimate
        </button>
      </div>
    </Sheet>
  );
}
