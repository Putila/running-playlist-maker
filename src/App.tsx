import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './App.css';

import { RaceStoreProvider, useRace } from './state/RaceStore.tsx';
import { usePersistentState } from './hooks/usePersistentState.ts';
import { useBpmProgress } from './hooks/useBpmProgress.ts';

import TopBar from './components/Shell/TopBar.tsx';
import BottomTabBar from './components/Shell/BottomTabBar.tsx';
import { TABS } from './components/Shell/tabs.ts';
import RaceSetupSheet from './components/Shell/RaceSetupSheet.tsx';
import SettingsSheet from './components/Shell/SettingsSheet.tsx';

import RouteScreen from './components/Screens/RouteScreen.tsx';
import PaceScreen from './components/Screens/PaceScreen.tsx';
import MusicScreen from './components/Screens/MusicScreen.tsx';
import FuelScreen from './components/Screens/FuelScreen.tsx';
import PlanScreen from './components/Screens/PlanScreen.tsx';

import { formatPace, formatTotalTime } from './utils/pace.ts';
import { daysUntil, formatShortDate } from './utils/raceDates.ts';
import { formatDecimal } from './utils/locale.ts';
import type { TabId } from './types/index.ts';

const VALID_TABS = new Set<string>(TABS.map((tab) => tab.id));

function Shell() {
  const { t } = useTranslation();
  const race = useRace();
  const [storedTab, setStoredTab] = usePersistentState<TabId>('tab', 'route');
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const bpmProgress = useBpmProgress();

  // A tab id persisted by an older build could no longer exist; fall back
  // rather than rendering an empty screen.
  const tab: TabId = VALID_TABS.has(storedTab) ? storedTab : 'route';

  const openSetup = useCallback(() => setSetupOpen(true), []);
  const closeSetup = useCallback(() => setSetupOpen(false), []);
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  const subtitle = (() => {
    switch (tab) {
      case 'route':
        return race.hasRoute
          ? t('shell.subtitle.routeLoaded', {
              distance: formatDecimal(race.totalDistanceKm, 2),
              name: race.routeName,
            })
          : t('shell.subtitle.noRoute', {
              date: formatShortDate(race.setup.raceDateIso),
            });
      case 'pace':
        return t('shell.subtitle.paceAverage', {
          pace: formatPace(race.avgPaceMinPerKm),
        });
      case 'music':
        return race.playlistName ?? t('shell.subtitle.noPlaylist');
      case 'fuel':
        return t('shell.subtitle.fuel', {
          carbs: race.fuelingPlan.inRace.carbsPerHour,
          fluid: race.fuelingPlan.inRace.fluidMlPerHour,
        });
      case 'plan': {
        const days = daysUntil(race.setup.raceDateIso);
        if (days === null) return formatShortDate(race.setup.raceDateIso);
        if (days > 1) return t('shell.subtitle.daysToGo', { count: days });
        if (days === 1) return t('shell.subtitle.tomorrow');
        if (days === 0) return t('shell.subtitle.raceDay');
        return formatShortDate(race.setup.raceDateIso);
      }
    }
  })();

  const incomplete: TabId[] = [];
  if (!race.hasRoute) incomplete.push('route');
  if (race.songs.length === 0) incomplete.push('music');

  return (
    <div className={`app-shell ${bpmProgress ? 'app-shell-scanning' : ''}`}>
      <TopBar
        title={race.setup.raceName || t('app.name')}
        subtitle={subtitle}
        metric={formatTotalTime(race.finishSeconds)}
        metricLabel={t('app.finish')}
        onRaceSetup={openSetup}
        onSettings={openSettings}
      />

      {bpmProgress && (
        <div
          className="scan-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={bpmProgress.total}
          aria-valuenow={bpmProgress.done}
          aria-label={t('settings.tempoData')}
        >
          <div
            className="scan-bar-fill"
            style={{
              width: `${bpmProgress.total === 0 ? 0 : (bpmProgress.done / bpmProgress.total) * 100}%`,
            }}
          />
          <span className="scan-bar-label num">
            {t('shell.scanning', {
              done: bpmProgress.done,
              total: bpmProgress.total,
            })}
          </span>
        </div>
      )}

      <main className="screen screen-enter" key={tab}>
        {tab === 'route' && <RouteScreen />}
        {tab === 'pace' && <PaceScreen />}
        {tab === 'music' && <MusicScreen />}
        {tab === 'fuel' && <FuelScreen />}
        {tab === 'plan' && <PlanScreen />}
      </main>

      <BottomTabBar active={tab} onChange={setStoredTab} incomplete={incomplete} />

      <RaceSetupSheet open={setupOpen} onClose={closeSetup} />
      <SettingsSheet
        open={settingsOpen}
        onClose={closeSettings}
        bpmProgress={bpmProgress}
      />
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
