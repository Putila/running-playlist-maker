import { useState } from 'react';

import { clampNumber } from './fuelFormat.ts';

interface NumberFieldProps {
  id: string;
  /** Includes the unit, e.g. 'Weight (kg)'. */
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  onChange: (value: number) => void;
}

/**
 * Numeric input that keeps whatever you are half way through typing on screen
 * while only ever handing the store a value inside range. A phone shows the
 * numeric keypad, and an out-of-range entry is clamped rather than rejected, so
 * the plan can never end up rendering a NaN.
 */
export default function NumberField({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  hint,
  onChange,
}: NumberFieldProps) {
  const [draft, setDraft] = useState(() => String(value));
  const [focused, setFocused] = useState(false);
  const [seenValue, setSeenValue] = useState(value);

  // A value changed elsewhere (a sweat test, another field) has to show up here,
  // but never while the field is being typed into.
  if (value !== seenValue) {
    setSeenValue(value);
    if (!focused) setDraft(String(value));
  }

  const parse = (raw: string): number | null => {
    if (raw.trim() === '') return null;
    const parsed = Number(raw.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  };

  const handleChange = (raw: string) => {
    setDraft(raw);
    const parsed = parse(raw);
    if (parsed !== null) onChange(clampNumber(parsed, min, max));
  };

  const handleBlur = (raw: string) => {
    setFocused(false);
    const parsed = parse(raw);
    setDraft(String(parsed === null ? value : clampNumber(parsed, min, max)));
  };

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
        value={draft}
        onFocus={() => {
          setFocused(true);
        }}
        onChange={(event) => handleChange(event.target.value)}
        onBlur={(event) => handleBlur(event.target.value)}
      />
      {hint && <p className="card-note fuel-field-hint">{hint}</p>}
    </div>
  );
}
