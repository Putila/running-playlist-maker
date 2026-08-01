import { useState } from 'react';
import { useTranslation } from 'react-i18next';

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
  const { t } = useTranslation();
  const { cadenceTarget, avgPaceMinPerKm, cadence } = useRace();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [oneToOneLow, oneToOneHigh] = cadenceTarget.bpmRange;
  const [halfLow, halfHigh] = cadenceTarget.halfTimeBpmRange;
  const isMeasured = cadence.measuredStepsPerMinute !== null;

  return (
    <section className="card cadence-card">
      <div className="card-header">
        <h2 className="card-title">{t('pace.cadence.title')}</h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setSettingsOpen(true)}
        >
          {t('common.adjust')}
        </button>
      </div>

      <div className="cadence-headline">
        <span className="cadence-value num">{cadenceTarget.stepsPerMinute}</span>
        <span className="cadence-unit">
          {t('pace.cadence.stepsPerMinute')}
          <span className="cadence-unit-sub num">
            {t('pace.cadence.atPace', { pace: formatPace(avgPaceMinPerKm) })}
          </span>
        </span>
      </div>

      <ul className="cadence-windows">
        <li className="cadence-window">
          <span className="cadence-window-label">
            {t('pace.cadence.oneBeatPerStep')}
          </span>
          <span className="cadence-window-value num">
            {oneToOneLow}&ndash;{oneToOneHigh} BPM
          </span>
        </li>
        <li className="cadence-window">
          <span className="cadence-window-label">
            {t('pace.cadence.oneBeatPerTwoSteps')}
            <span className="cadence-window-hint">
              {t('pace.cadence.mostMusicHint')}
            </span>
          </span>
          <span className="cadence-window-value num">
            {halfLow}&ndash;{halfHigh} BPM
          </span>
        </li>
      </ul>

      <p className="card-note">
        {isMeasured
          ? t('pace.cadence.measuredNote', {
              steps: cadence.measuredStepsPerMinute,
              unit: t('common.spm'),
              pace: formatPace(cadence.measuredAtPaceMinPerKm),
            })
          : t('pace.cadence.estimatedNote', { height: cadence.heightCm })}
      </p>

      <p className="card-note cadence-caveat">
        <Icon name="info" size={14} className="cadence-caveat-icon" />
        {t('pace.cadence.caveat')}
      </p>

      <CadenceSettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </section>
  );
}
