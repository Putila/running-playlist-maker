import { useState } from 'react';

import Icon from '../ui/Icon.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatPace } from '../../utils/pace.ts';
import CadenceSettingsSheet from './CadenceSettingsSheet.tsx';

/**
 * Target step rate for the plan, and the music tempo that matches it.
 *
 * Cadence is a useful number on its own — it is what a watch reports and what
 * coaches talk about — so this earns its place before any song has a BPM
 * attached. The BPM windows are what phase 2 will check a playlist against.
 */
export default function CadenceCard() {
  const { cadenceTarget, avgPaceMinPerKm, cadence } = useRace();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [oneToOneLow, oneToOneHigh] = cadenceTarget.bpmRange;
  const [halfLow, halfHigh] = cadenceTarget.halfTimeBpmRange;
  const isMeasured = cadence.measuredStepsPerMinute !== null;

  return (
    <section className="card cadence-card">
      <div className="card-header">
        <h2 className="card-title">Cadence &amp; music tempo</h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setSettingsOpen(true)}
        >
          Adjust
        </button>
      </div>

      <div className="cadence-headline">
        <span className="cadence-value num">{cadenceTarget.stepsPerMinute}</span>
        <span className="cadence-unit">
          steps per minute
          <span className="cadence-unit-sub num">
            at {formatPace(avgPaceMinPerKm)}/km
          </span>
        </span>
      </div>

      <ul className="cadence-windows">
        <li className="cadence-window">
          <span className="cadence-window-label">One beat per step</span>
          <span className="cadence-window-value num">
            {oneToOneLow}&ndash;{oneToOneHigh} BPM
          </span>
        </li>
        <li className="cadence-window">
          <span className="cadence-window-label">
            One beat per two steps
            <span className="cadence-window-hint">where most music sits</span>
          </span>
          <span className="cadence-window-value num">
            {halfLow}&ndash;{halfHigh} BPM
          </span>
        </li>
      </ul>

      <p className="card-note">
        {isMeasured ? (
          <>
            Fitted to your measured {cadence.measuredStepsPerMinute} spm at{' '}
            {formatPace(cadence.measuredAtPaceMinPerKm)}/km.
          </>
        ) : (
          <>
            Estimated from your height ({cadence.heightCm} cm). The height
            adjustment is a rule of thumb — if your watch reports your cadence,
            entering it is strictly better.
          </>
        )}
      </p>

      <p className="card-note cadence-caveat">
        <Icon name="info" size={14} className="cadence-caveat-icon" />
        Running to the beat mainly makes the effort feel easier and helps hold a
        rhythm. The evidence that it makes you faster is weak, so treat this as
        comfort, not free speed.
      </p>

      <CadenceSettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </section>
  );
}
