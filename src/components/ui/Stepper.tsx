import Icon from './Icon.tsx';

interface StepperProps {
  /** Formatted value, e.g. "1:52:30" or "5:20". */
  display: string;
  unit: string;
  onDecrement: () => void;
  onIncrement: () => void;
  decrementLabel: string;
  incrementLabel: string;
  disabled?: boolean;
}

/**
 * Large minus/value/plus control. Typing "5:30" into a text field is painful on
 * a phone, so every numeric race input is nudged instead of typed.
 */
export default function Stepper({
  display,
  unit,
  onDecrement,
  onIncrement,
  decrementLabel,
  incrementLabel,
  disabled = false,
}: StepperProps) {
  return (
    <div className="stepper">
      <button
        type="button"
        className="stepper-btn"
        onClick={onDecrement}
        disabled={disabled}
        aria-label={decrementLabel}
      >
        <Icon name="minus" size={22} />
      </button>
      <div className="stepper-value">
        <span className="stepper-number">{display}</span>
        <span className="stepper-unit">{unit}</span>
      </div>
      <button
        type="button"
        className="stepper-btn"
        onClick={onIncrement}
        disabled={disabled}
        aria-label={incrementLabel}
      >
        <Icon name="plus" size={22} />
      </button>
    </div>
  );
}
