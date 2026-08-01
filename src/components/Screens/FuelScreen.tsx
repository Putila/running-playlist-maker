import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import FuelInputChips from '../Fuel/FuelInputChips.tsx';
import FuelSettingsSheet from '../Fuel/FuelSettingsSheet.tsx';
import SweatTestSheet from '../Fuel/SweatTestSheet.tsx';
import InRaceView from '../Fuel/InRaceView.tsx';
import CarbLoadPlanView from '../Fuel/CarbLoadPlanView.tsx';
import HydrationPlanView from '../Fuel/HydrationPlanView.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { resolveFuelMessage } from '../Fuel/fuelFormat.ts';
import './FuelScreen.css';

type FuelView = 'inRace' | 'carbLoad' | 'hydration';

/**
 * The Fuel tab.
 *
 * 'In race' is the default because it is the only view that gets read while
 * running. The inputs every number derives from stay pinned above the views, so
 * a plan is never read without the assumptions that produced it, and the
 * nutrition disclaimer sits below all three views for the same reason.
 */
export default function FuelScreen() {
  const { t } = useTranslation();
  const [view, setView] = useState<FuelView>('inRace');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sweatTestOpen, setSweatTestOpen] = useState(false);
  const { fuelingPlan } = useRace();

  const views: SegmentedOption<FuelView>[] = [
    { value: 'inRace', label: t('fuel.views.inRace'), icon: 'zap' },
    { value: 'carbLoad', label: t('fuel.views.carbLoad'), icon: 'cup' },
    { value: 'hydration', label: t('fuel.views.hydration'), icon: 'droplet' },
  ];

  const openSweatTest = () => {
    // One sheet at a time; the sweat test is reached from inside the settings.
    setSettingsOpen(false);
    setSweatTestOpen(true);
  };

  return (
    <div className="fuel-screen">
      <div className="fuel-summary">
        <div className="section-label">
          {t('fuel.yourDetails')}
          <span className="fuel-section-hint">{t('fuel.tapToChange')}</span>
        </div>
        <FuelInputChips onOpen={() => setSettingsOpen(true)} />
      </div>

      <Segmented
        options={views}
        value={view}
        onChange={setView}
        ariaLabel={t('fuel.viewAriaLabel')}
      />

      {view === 'inRace' && <InRaceView />}
      {view === 'carbLoad' && <CarbLoadPlanView />}
      {view === 'hydration' && <HydrationPlanView />}

      <p className="card-note fuel-disclaimer">
        {resolveFuelMessage(t, fuelingPlan.disclaimer)}
      </p>

      <FuelSettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenSweatTest={openSweatTest}
      />
      <SweatTestSheet
        open={sweatTestOpen}
        onClose={() => setSweatTestOpen(false)}
      />
    </div>
  );
}
