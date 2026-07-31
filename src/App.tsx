import { useCallback, useState } from 'react';
import './App.css';

import { RaceStoreProvider, useRace } from './state/RaceStore.tsx';
import { usePersistentState } from './hooks/usePersistentState.ts';

import TopBar from './components/Shell/TopBar.tsx';
import BottomTabBar, { TABS } from './components/Shell/BottomTabBar.tsx';
import RaceSetupSheet from './components/Shell/RaceSetupSheet.tsx';

import RouteScreen from './components/Screens/RouteScreen.tsx';
import PaceScreen from './components/Screens/PaceScreen.tsx';
import MusicScreen from './components/Screens/MusicScreen.tsx';
import FuelScreen from './components/Screens/FuelScreen.tsx';
import PlanScreen from './components/Screens/PlanScreen.tsx';

import { formatPace, formatTotalTime } from './utils/pace.ts';
import { daysUntil, formatShortDate } from './utils/raceDates.ts';
import type { TabId } from './types/index.ts';

const VALID_TABS = new Set<string>(TABS.map((tab) => tab.id));

function Shell() {
  const race = useRace();
  const [storedTab, setStoredTab] = usePersistentState<TabId>('tab', 'route');
  const [setupOpen, setSetupOpen] = useState(false);

  // A tab id persisted by an older build could no longer exist; fall back
  // rather than rendering an empty screen.
  const tab: TabId = VALID_TABS.has(storedTab) ? storedTab : 'route';

  const openSetup = useCallback(() => setSetupOpen(true), []);
  const closeSetup = useCallback(() => setSetupOpen(false), []);

  const subtitle = (() => {
    switch (tab) {
      case 'route':
        return race.hasRoute
          ? `${race.totalDistanceKm.toFixed(2)} km · ${race.routeName}`
          : `${formatShortDate(race.setup.raceDateIso)} · no route yet`;
      case 'pace':
        return `${formatPace(race.avgPaceMinPerKm)}/km average`;
      case 'music':
        return race.playlistName ?? 'No playlist yet';
      case 'fuel':
        return `${race.fuelingPlan.inRace.carbsPerHour} g carbs/h · ${race.fuelingPlan.inRace.fluidMlPerHour} ml/h`;
      case 'plan': {
        const days = daysUntil(race.setup.raceDateIso);
        if (days === null) return formatShortDate(race.setup.raceDateIso);
        if (days > 1) return `${days} days to go`;
        if (days === 1) return 'Tomorrow';
        if (days === 0) return 'Race day';
        return formatShortDate(race.setup.raceDateIso);
      }
    }
  })();

  const incomplete: TabId[] = [];
  if (!race.hasRoute) incomplete.push('route');
  if (race.songs.length === 0) incomplete.push('music');

  return (
    <div className="app-shell">
      <TopBar
        title={race.setup.raceName || 'mara-helper'}
        subtitle={subtitle}
        metric={formatTotalTime(race.finishSeconds)}
        metricLabel="finish"
        onSettings={openSetup}
      />

      <main className="screen screen-enter" key={tab}>
        {tab === 'route' && <RouteScreen />}
        {tab === 'pace' && <PaceScreen />}
        {tab === 'music' && <MusicScreen />}
        {tab === 'fuel' && <FuelScreen />}
        {tab === 'plan' && <PlanScreen />}
      </main>

      <BottomTabBar active={tab} onChange={setStoredTab} incomplete={incomplete} />

      <RaceSetupSheet open={setupOpen} onClose={closeSetup} />
    </div>
  );
}

export default function App() {
  return (
    <RaceStoreProvider>
      <Shell />
    </RaceStoreProvider>
  );
}
