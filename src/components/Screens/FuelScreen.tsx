import { useState } from 'react';

import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import FuelInputChips from '../Fuel/FuelInputChips.tsx';
import FuelSettingsSheet from '../Fuel/FuelSettingsSheet.tsx';
import SweatTestSheet from '../Fuel/SweatTestSheet.tsx';
import InRaceView from '../Fuel/InRaceView.tsx';
import CarbLoadPlanView from '../Fuel/CarbLoadPlanView.tsx';
import HydrationPlanView from '../Fuel/HydrationPlanView.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import './FuelScreen.css';

type FuelView = 'inRace' | 'carbLoad' | 'hydration';

const VIEWS: SegmentedOption<FuelView>[] = [
  { value: 'inRace', label: 'In race', icon: 'zap' },
  { value: 'carbLoad', label: 'Carb load', icon: 'cup' },
  { value: 'hydration', label: 'Hydration', icon: 'droplet' },
];

/**
 * The Fuel tab.
 *
 * 'In race' is the default because it is the only view that gets read while
 * running. The inputs every number derives from stay pinned above the views, so
 * a plan is never read without the assumptions that produced it.
 */
export default function FuelScreen() {
  const [view, setView] = useState<FuelView>('inRace');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sweatTestOpen, setSweatTestOpen] = useState(false);
  const { fuelingPlan } = useRace();

  const openSweatTest = () => {
    // One sheet at a time; the sweat test is reached from inside the settings.
    setSettingsOpen(false);
    setSweatTestOpen(true);
  };

  return (
    <div className="fuel-screen">
      <div className="fuel-summary">
        <div className="section-label">
          Your details
          <span className="fuel-section-hint">tap to change</span>
        </div>
        <FuelInputChips onOpen={() => setSettingsOpen(true)} />
      </div>

      <Segmented
        options={VIEWS}
        value={view}
        onChange={setView}
        ariaLabel="Fuel view"
      />

      {view === 'inRace' && <InRaceView />}
      {view === 'carbLoad' && <CarbLoadPlanView />}
      {view === 'hydration' && <HydrationPlanView />}

      <p className="card-note fuel-disclaimer">{fuelingPlan.disclaimer}</p>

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
