import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { useGpxParser } from '../hooks/useGpxParser.ts';
import { useSpotifyAuth } from '../hooks/useSpotifyAuth.ts';
import { useStorage } from '../hooks/useStorage.ts';
import { usePersistentState } from '../hooks/usePersistentState.ts';

import { calculateElevationPerKm } from '../utils/pace.ts';
import { getStrategyById } from '../utils/pacingStrategies.ts';
import { splitIntoKilometerSegments, computeSongPlacements } from '../utils/songPlacement.ts';
import {
  buildTimeTable,
  distanceToTime,
  totalTimeFromTable,
  type TimeTableEntry,
} from '../utils/timing.ts';
import {
  buildFuelingPlan,
  type FuelingPlan,
} from '../utils/fueling.ts';
import {
  buildRaceFuelSchedule,
  buildStationTimings,
  parseStationsFromWaypoints,
  type RaceStation,
  type ScheduledFuelItem,
  type StationTiming,
} from '../utils/raceSchedule.ts';
import { reorderPlaylistOnSpotify } from '../utils/spotify.ts';
import { spotifyErrorKey, type SpotifyErrorKey } from '../utils/spotifyErrors.ts';
import { cadenceTargetFor, type CadenceTarget } from '../utils/cadence.ts';

import type { GpxWaypoint } from '../utils/gpx.ts';
import type { RouteData } from '../services/storage.ts';
import type {
  CadenceSettings,
  FuelSettings,
  KilometerSegment,
  PaceEntry,
  RaceSetup,
  Song,
  SongPlacement,
  TrackPoint,
} from '../types/index.ts';

/** Official half-marathon distance, used when no GPX route is loaded yet. */
const FALLBACK_DISTANCE_KM = 21.0975;

const DEFAULT_SETUP: RaceSetup = {
  raceName: 'Helsinki Half Marathon',
  raceDateIso: '2026-08-22',
  raceStartTime: '15:00',
  targetTimeSeconds: 6750, // 1:52:30
  strategyId: 'even',
};

const DEFAULT_FUEL: FuelSettings = {
  weightKg: 72,
  temperatureC: 20,
  humidityPct: 65,
  sweatRateLPerH: null,
  sweatSodiumMgPerL: 900,
  carbGramsPerServing: 25,
};

const DEFAULT_CADENCE: CadenceSettings = {
  heightCm: 178,
  measuredStepsPerMinute: null,
  measuredAtPaceMinPerKm: 5.5,
};

export type SyncStatus = 'idle' | 'syncing' | 'success' | 'error';

interface RaceStoreValue {
  // --- Route ---
  routeName: string;
  trackPoints: TrackPoint[];
  waypoints: GpxWaypoint[];
  segments: KilometerSegment[];
  stations: RaceStation[];
  stationTimings: StationTiming[];
  totalDistanceKm: number;
  totalDistanceMeters: number;
  hasRoute: boolean;
  gpxLoading: boolean;
  gpxError: string | null;
  loadGpxFile: (file: File) => Promise<void>;
  loadGpxContent: (content: string, name: string) => void;
  clearRoute: () => void;
  savedRoutes: RouteData[];
  loadSavedRoute: (route: RouteData) => void;
  deleteSavedRoute: (id: string) => Promise<void>;

  // --- Race setup ---
  setup: RaceSetup;
  updateSetup: (patch: Partial<RaceSetup>) => void;

  // --- Pace ---
  paces: PaceEntry[];
  setPaceForKm: (kmIndex: number, paceMinPerKm: number) => void;
  setAllPaces: (paceMinPerKm: number) => void;
  setTargetTimeSeconds: (seconds: number) => void;
  setStrategyId: (id: string) => void;
  regeneratePaces: () => void;
  elevationsPerKm: { gain: number; loss: number }[];
  timeTable: TimeTableEntry[];
  finishSeconds: number;
  avgPaceMinPerKm: number;
  /** Distance used for planning: the route when loaded, else a half marathon. */
  planningDistanceKm: number;

  // --- Music ---
  token: string | null;
  isAuthenticated: boolean;
  isRestoringAuth: boolean;
  /** A translation key, not prose: the hook that sets it has no translator. */
  authError: SpotifyErrorKey | null;
  login: () => void;
  logout: () => void;
  songs: Song[];
  playlistId: string | null;
  playlistName: string | null;
  placements: SongPlacement[];
  selectPlaylist: (songs: Song[], playlistId: string, playlistName: string) => void;
  clearPlaylist: () => void;
  reorderSongs: (songs: Song[]) => void;
  moveSong: (from: number, to: number) => void;
  deleteSong: (songId: string) => void;
  addSong: (song: Song) => void;
  syncStatus: SyncStatus;
  /** A translation key, not prose. */
  syncError: SpotifyErrorKey | null;
  syncToSpotify: () => Promise<void>;

  // --- Fuel ---
  fuel: FuelSettings;
  updateFuel: (patch: Partial<FuelSettings>) => void;
  fuelingPlan: FuelingPlan;
  fuelSchedule: ScheduledFuelItem[];

  // --- Cadence ---
  cadence: CadenceSettings;
  updateCadence: (patch: Partial<CadenceSettings>) => void;
  /** Step rate and BPM windows for the plan's average pace. */
  cadenceTarget: CadenceTarget;
  /** The same for one kilometre's pace, since paces vary through a race. */
  cadenceTargetForPace: (paceMinPerKm: number) => CadenceTarget;
}

const RaceStoreContext = createContext<RaceStoreValue | null>(null);

/**
 * Single source of truth for the whole race plan. Screens read what they need
 * from here rather than having thirty props threaded down through the shell.
 */
export function RaceStoreProvider({ children }: { children: ReactNode }) {
  const storage = useStorage();

  // --- Route ------------------------------------------------------------
  const [gpxContent, setGpxContent] = useState<string | null>(null);
  const [routeName, setRouteName] = useState('');
  const [savedRoutes, setSavedRoutes] = useState<RouteData[]>([]);
  const { trackPoints, waypoints, loading: gpxLoading, error: gpxError } =
    useGpxParser(gpxContent);

  const refreshSavedRoutes = useCallback(() => {
    void storage.listRoutes().then(setSavedRoutes);
  }, [storage]);

  useEffect(() => {
    refreshSavedRoutes();
  }, [refreshSavedRoutes]);

  const totalDistanceMeters = useMemo(
    () =>
      trackPoints.length === 0
        ? 0
        : trackPoints[trackPoints.length - 1].distanceFromStart,
    [trackPoints],
  );
  const totalDistanceKm = totalDistanceMeters / 1000;
  const hasRoute = trackPoints.length > 0;
  const planningDistanceKm = hasRoute ? totalDistanceKm : FALLBACK_DISTANCE_KM;

  const segments = useMemo(
    () => splitIntoKilometerSegments(trackPoints),
    [trackPoints],
  );

  const stations = useMemo(
    () => parseStationsFromWaypoints(waypoints, trackPoints),
    [waypoints, trackPoints],
  );

  const elevationsPerKm = useMemo(
    () =>
      trackPoints.length === 0
        ? []
        : calculateElevationPerKm(trackPoints, totalDistanceKm),
    [trackPoints, totalDistanceKm],
  );

  // --- Race setup -------------------------------------------------------
  const [setup, setSetup] = usePersistentState<RaceSetup>('setup', DEFAULT_SETUP);

  // --- Pace -------------------------------------------------------------
  const [paces, setPaces] = usePersistentState<PaceEntry[]>('paces', []);
  // The distance the current paces were generated for. Without this, loading a
  // 21.42 km GPX over the 21.0975 km fallback would keep the fallback's paces:
  // both round up to 22 kilometre entries, so a count check alone sees no change
  // and the finish time silently drifts from the target.
  const [paceBasisKm, setPaceBasisKm] = usePersistentState<number>(
    'paceBasisKm',
    0,
  );

  const generate = useCallback(
    (targetTimeSeconds: number, strategyId: string, distanceKm: number) => {
      if (distanceKm <= 0) return [];
      const strategy = getStrategyById(strategyId) ?? getStrategyById('even');
      if (!strategy) return [];
      const targetPace = targetTimeSeconds / 60 / distanceKm;
      return strategy.generate(distanceKm, targetPace, elevationsPerKm);
    },
    [elevationsPerKm],
  );

  const applyPaces = useCallback(
    (targetTimeSeconds: number, strategyId: string, distanceKm: number) => {
      setPaces(generate(targetTimeSeconds, strategyId, distanceKm));
      setPaceBasisKm(distanceKm);
    },
    [generate, setPaces, setPaceBasisKm],
  );

  // Regenerate when the route's length changes, or when the stored paces do not
  // cover it (first visit, or a different race loaded).
  const expectedPaceCount = Math.ceil(planningDistanceKm);
  const basisIsStale = Math.abs(paceBasisKm - planningDistanceKm) > 0.005;
  useEffect(() => {
    if (expectedPaceCount <= 0) return;
    if (paces.length === expectedPaceCount && !basisIsStale) return;
    applyPaces(setup.targetTimeSeconds, setup.strategyId, planningDistanceKm);
    // `paces` is intentionally excluded: this only reacts to route changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expectedPaceCount, basisIsStale, planningDistanceKm, applyPaces]);

  const setTargetTimeSeconds = useCallback(
    (seconds: number) => {
      const clamped = Math.max(600, Math.min(36000, Math.round(seconds)));
      setSetup((previous) => ({ ...previous, targetTimeSeconds: clamped }));
      applyPaces(clamped, setup.strategyId, planningDistanceKm);
    },
    [applyPaces, planningDistanceKm, setSetup, setup.strategyId],
  );

  const setStrategyId = useCallback(
    (id: string) => {
      setSetup((previous) => ({ ...previous, strategyId: id }));
      applyPaces(setup.targetTimeSeconds, id, planningDistanceKm);
    },
    [applyPaces, planningDistanceKm, setSetup, setup.targetTimeSeconds],
  );

  const regeneratePaces = useCallback(() => {
    applyPaces(setup.targetTimeSeconds, setup.strategyId, planningDistanceKm);
  }, [applyPaces, planningDistanceKm, setup.strategyId, setup.targetTimeSeconds]);

  const setPaceForKm = useCallback(
    (kmIndex: number, paceMinPerKm: number) => {
      setPaces((previous) =>
        previous.map((entry) =>
          entry.kmIndex === kmIndex ? { ...entry, paceMinPerKm } : entry,
        ),
      );
    },
    [setPaces],
  );

  const setAllPaces = useCallback(
    (paceMinPerKm: number) => {
      setPaces((previous) => previous.map((entry) => ({ ...entry, paceMinPerKm })));
    },
    [setPaces],
  );

  // Kilometer segments for timing: real ones when a route is loaded, otherwise
  // synthetic ones so the Pace and Fuel tabs work before any GPX upload.
  const timingSegments = useMemo<KilometerSegment[]>(() => {
    if (segments.length > 0) return segments;
    const count = Math.ceil(planningDistanceKm);
    const synthetic: KilometerSegment[] = [];
    for (let km = 0; km < count; km++) {
      synthetic.push({
        kmIndex: km,
        startDistance: km * 1000,
        endDistance: Math.min((km + 1) * 1000, planningDistanceKm * 1000),
        points: [],
      });
    }
    return synthetic;
  }, [segments, planningDistanceKm]);

  const timeTable = useMemo(
    () => buildTimeTable(timingSegments, paces),
    [timingSegments, paces],
  );

  const finishSeconds = useMemo(() => totalTimeFromTable(timeTable), [timeTable]);

  const avgPaceMinPerKm =
    planningDistanceKm > 0 ? finishSeconds / 60 / planningDistanceKm : 0;

  const stationTimings = useMemo(
    () => buildStationTimings(stations, timeTable, setup.raceStartTime),
    [stations, timeTable, setup.raceStartTime],
  );

  // --- Route loading ----------------------------------------------------
  const persistRoute = useCallback(
    (content: string, name: string) => {
      // Distance is filled in once parsing finishes; store what we know now so
      // the route appears in "Your routes" immediately.
      void storage
        .saveRoute({
          id: `route-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`,
          name,
          gpxContent: content,
          distanceKm: 0,
          createdAt: new Date().toISOString(),
        })
        .then(refreshSavedRoutes);
    },
    [storage, refreshSavedRoutes],
  );

  const loadGpxContent = useCallback(
    (content: string, name: string) => {
      setGpxContent(content);
      setRouteName(name);
      persistRoute(content, name);
    },
    [persistRoute],
  );

  const loadGpxFile = useCallback(
    async (file: File) => {
      const content = await file.text();
      loadGpxContent(content, file.name.replace(/\.gpx$/i, ''));
    },
    [loadGpxContent],
  );

  const loadSavedRoute = useCallback((route: RouteData) => {
    setGpxContent(route.gpxContent);
    setRouteName(route.name);
  }, []);

  const clearRoute = useCallback(() => {
    setGpxContent(null);
    setRouteName('');
  }, []);

  const deleteSavedRoute = useCallback(
    async (id: string) => {
      await storage.deleteRoute(id);
      refreshSavedRoutes();
    },
    [storage, refreshSavedRoutes],
  );

  // Backfill the stored distance once the GPX has been parsed.
  useEffect(() => {
    if (!routeName || totalDistanceKm <= 0) return;
    const match = savedRoutes.find((route) => route.name === routeName);
    if (!match || Math.abs(match.distanceKm - totalDistanceKm) < 0.01) return;
    void storage
      .saveRoute({ ...match, distanceKm: totalDistanceKm })
      .then(refreshSavedRoutes);
  }, [routeName, totalDistanceKm, savedRoutes, storage, refreshSavedRoutes]);

  // --- Music ------------------------------------------------------------
  const {
    token,
    isAuthenticated,
    isRestoring: isRestoringAuth,
    error: authError,
    login,
    logout,
  } = useSpotifyAuth();

  const [songs, setSongs] = useState<Song[]>([]);
  const [playlistId, setPlaylistId] = useState<string | null>(null);
  const [playlistName, setPlaylistName] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<SpotifyErrorKey | null>(null);

  const selectPlaylist = useCallback(
    (nextSongs: Song[], id: string, name: string) => {
      setSongs(nextSongs);
      setPlaylistId(id);
      setPlaylistName(name);
    },
    [],
  );

  const clearPlaylist = useCallback(() => {
    setSongs([]);
    setPlaylistId(null);
    setPlaylistName(null);
    setSyncStatus('idle');
    setSyncError(null);
  }, []);

  const reorderSongs = useCallback((next: Song[]) => setSongs(next), []);

  const moveSong = useCallback((from: number, to: number) => {
    setSongs((previous) => {
      if (
        from === to ||
        from < 0 ||
        to < 0 ||
        from >= previous.length ||
        to >= previous.length
      ) {
        return previous;
      }
      const next = [...previous];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }, []);

  const deleteSong = useCallback((songId: string) => {
    setSongs((previous) => previous.filter((song) => song.id !== songId));
  }, []);

  const addSong = useCallback((song: Song) => {
    setSongs((previous) =>
      previous.some((existing) => existing.id === song.id)
        ? previous
        : [...previous, song],
    );
  }, []);

  const syncToSpotify = useCallback(async () => {
    if (!token || !playlistId || songs.length === 0) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      await reorderPlaylistOnSpotify(
        token,
        playlistId,
        songs.map((song) => song.uri),
      );
      setSyncStatus('success');
    } catch (error) {
      setSyncStatus('error');
      // A key rather than error.message, which was always English. The status
      // still reaches the reader: a 429 says it is rate limited, not just that
      // saving failed.
      console.warn('Saving the playlist order failed', error);
      setSyncError(spotifyErrorKey(error) ?? 'spotify.errors.saveOrder');
    }
  }, [token, playlistId, songs]);

  const placements = useMemo(
    () => computeSongPlacements(timingSegments, paces, songs, trackPoints),
    [timingSegments, paces, songs, trackPoints],
  );

  // --- Fuel -------------------------------------------------------------
  const [fuel, setFuel] = usePersistentState<FuelSettings>('fuel', DEFAULT_FUEL);

  const updateFuel = useCallback(
    (patch: Partial<FuelSettings>) => {
      setFuel((previous) => ({ ...previous, ...patch }));
    },
    [setFuel],
  );

  const updateSetup = useCallback(
    (patch: Partial<RaceSetup>) => {
      setSetup((previous) => ({ ...previous, ...patch }));
    },
    [setSetup],
  );

  // --- Cadence ------------------------------------------------------------
  const [cadence, setCadence] = usePersistentState<CadenceSettings>(
    'cadence',
    DEFAULT_CADENCE,
  );

  const updateCadence = useCallback(
    (patch: Partial<CadenceSettings>) => {
      setCadence((previous) => ({ ...previous, ...patch }));
    },
    [setCadence],
  );

  const cadenceTargetForPace = useCallback(
    (paceMinPerKm: number) =>
      cadenceTargetFor(
        paceMinPerKm,
        cadence.heightCm,
        cadence.measuredStepsPerMinute === null
          ? null
          : {
              measuredStepsPerMinute: cadence.measuredStepsPerMinute,
              atPaceMinPerKm: cadence.measuredAtPaceMinPerKm,
            },
      ),
    [cadence],
  );

  const cadenceTarget = useMemo(
    () => cadenceTargetForPace(avgPaceMinPerKm),
    [cadenceTargetForPace, avgPaceMinPerKm],
  );

  const fuelingPlan = useMemo(
    () =>
      buildFuelingPlan({
        profile: {
          weightKg: fuel.weightKg,
          sweatRateLPerH: fuel.sweatRateLPerH ?? undefined,
          sweatSodiumMgPerL: fuel.sweatSodiumMgPerL,
        },
        conditions: {
          temperatureC: fuel.temperatureC,
          humidityPct: fuel.humidityPct,
        },
        raceDurationSeconds: finishSeconds,
        avgPaceMinPerKm: avgPaceMinPerKm,
        raceDateIso: setup.raceDateIso,
        carbGramsPerServing: fuel.carbGramsPerServing,
      }),
    [fuel, finishSeconds, avgPaceMinPerKm, setup.raceDateIso],
  );

  const fuelSchedule = useMemo(
    () =>
      buildRaceFuelSchedule({
        stations,
        timeTable,
        totalDistance:
          totalDistanceMeters > 0 ? totalDistanceMeters : planningDistanceKm * 1000,
        targets: {
          servingCount: fuelingPlan.inRace.servingCount,
          carbGramsPerServing: fuelingPlan.inRace.carbGramsPerServing,
          fluidMlPerHour: fuelingPlan.inRace.fluidMlPerHour,
          sodiumMgPerHour: fuelingPlan.inRace.sodiumMgPerHour,
          carbsPerHour: fuelingPlan.inRace.carbsPerHour,
        },
        raceStartTime: setup.raceStartTime,
      }),
    [
      stations,
      timeTable,
      totalDistanceMeters,
      planningDistanceKm,
      fuelingPlan,
      setup.raceStartTime,
    ],
  );

  const value = useMemo<RaceStoreValue>(
    () => ({
      routeName,
      trackPoints,
      waypoints,
      segments,
      stations,
      stationTimings,
      totalDistanceKm,
      totalDistanceMeters,
      hasRoute,
      gpxLoading,
      gpxError,
      loadGpxFile,
      loadGpxContent,
      clearRoute,
      savedRoutes,
      loadSavedRoute,
      deleteSavedRoute,

      setup,
      updateSetup,

      paces,
      setPaceForKm,
      setAllPaces,
      setTargetTimeSeconds,
      setStrategyId,
      regeneratePaces,
      elevationsPerKm,
      timeTable,
      finishSeconds,
      avgPaceMinPerKm,
      planningDistanceKm,

      token,
      isAuthenticated,
      isRestoringAuth,
      authError,
      login,
      logout,
      songs,
      playlistId,
      playlistName,
      placements,
      selectPlaylist,
      clearPlaylist,
      reorderSongs,
      moveSong,
      deleteSong,
      addSong,
      syncStatus,
      syncError,
      syncToSpotify,

      fuel,
      updateFuel,
      fuelingPlan,
      fuelSchedule,

      cadence,
      updateCadence,
      cadenceTarget,
      cadenceTargetForPace,
    }),
    [
      routeName,
      trackPoints,
      waypoints,
      segments,
      stations,
      stationTimings,
      totalDistanceKm,
      totalDistanceMeters,
      hasRoute,
      gpxLoading,
      gpxError,
      loadGpxFile,
      loadGpxContent,
      clearRoute,
      savedRoutes,
      loadSavedRoute,
      deleteSavedRoute,
      setup,
      updateSetup,
      paces,
      setPaceForKm,
      setAllPaces,
      setTargetTimeSeconds,
      setStrategyId,
      regeneratePaces,
      elevationsPerKm,
      timeTable,
      finishSeconds,
      avgPaceMinPerKm,
      planningDistanceKm,
      token,
      isAuthenticated,
      isRestoringAuth,
      authError,
      login,
      logout,
      songs,
      playlistId,
      playlistName,
      placements,
      selectPlaylist,
      clearPlaylist,
      reorderSongs,
      moveSong,
      deleteSong,
      addSong,
      syncStatus,
      syncError,
      syncToSpotify,
      fuel,
      updateFuel,
      fuelingPlan,
      fuelSchedule,
      cadence,
      updateCadence,
      cadenceTarget,
      cadenceTargetForPace,
    ],
  );

  return (
    <RaceStoreContext.Provider value={value}>{children}</RaceStoreContext.Provider>
  );
}

/**
 * Read the race plan. Throws when used outside the provider so a missing
 * wrapper fails loudly in development instead of rendering empty screens.
 */
export function useRace(): RaceStoreValue {
  const value = useContext(RaceStoreContext);
  if (!value) {
    throw new Error('useRace must be used inside a RaceStoreProvider');
  }
  return value;
}

/** Elapsed race time in seconds at a distance in meters. */
export function useElapsedAt(distanceMeters: number): number {
  const { timeTable } = useRace();
  return distanceToTime(distanceMeters, timeTable);
}
